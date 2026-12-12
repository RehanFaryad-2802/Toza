const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const HttpError = require("../utils/httpError");

const router = express.Router();
router.use(requireAuth);

async function requireMember(conversationId, userId) {
  const result = await pool.query(
    "SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
    [conversationId, userId]
  );
  if (!result.rows[0]) throw new HttpError(403, "You are not a member of this conversation.", "FORBIDDEN");
}

async function requireAdmin(conversationId, userId) {
  const result = await pool.query(
    "SELECT role FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
    [conversationId, userId]
  );
  if (!result.rows[0] || !["owner", "admin"].includes(result.rows[0].role)) {
    throw new HttpError(403, "Only an admin can change this group.", "FORBIDDEN");
  }
}

router.post("/", async (req, res, next) => {
  const client = await pool.connect();
  try {
    const type = req.body.type === "group" ? "group" : "direct";
    const userIds = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.map(String))] : [];
    if (!userIds.length && type === "direct") throw new HttpError(400, "At least one other member is required.", "VALIDATION_ERROR");
    await client.query("BEGIN");
    if (type === "direct" && userIds.length === 1) {
      const existing = await client.query(
        `SELECT c.*
         FROM conversations c
         JOIN conversation_members cm1 ON cm1.conversation_id=c.id
         JOIN conversation_members cm2 ON cm2.conversation_id=c.id
         WHERE c.type='direct'
           AND cm1.user_id=$1 AND cm2.user_id=$2
         LIMIT 1`,
        [req.user.id, userIds[0]]
      );
      if (existing.rows[0]) {
        await client.query("COMMIT");
        return res.status(200).json(existing.rows[0]);
      }
    }
    const userCheck = await client.query(
      "SELECT id FROM users WHERE id = ANY($1::uuid[])",
      [userIds]
    );
    if (userCheck.rowCount !== userIds.length) throw new HttpError(400, "One or more members do not exist.", "VALIDATION_ERROR");
    const conversation = (await client.query(
      "INSERT INTO conversations (type,title,created_by) VALUES ($1,$2,$3) RETURNING *",
      [type, req.body.title || null, req.user.id]
    )).rows[0];
    await client.query(
      "INSERT INTO conversation_members (conversation_id,user_id,role) VALUES ($1,$2,'owner')",
      [conversation.id, req.user.id]
    );
    for (const userId of userIds) {
      await client.query(
        "INSERT INTO conversation_members (conversation_id,user_id,role) VALUES ($1,$2,'member')",
        [conversation.id, userId]
      );
    }
    await client.query("COMMIT");
    res.status(201).json(conversation);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

router.get("/", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT c.*, cm.role, cm.last_read_at
       FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id
       WHERE cm.user_id=$1 ORDER BY c.updated_at DESC`,
      [req.user.id]
    );
    res.json({ conversations: result.rows });
  } catch (error) { next(error); }
});

router.get("/:id", async (req, res, next) => {
  try {
    await requireMember(req.params.id, req.user.id);
    const conversation = (await pool.query("SELECT * FROM conversations WHERE id=$1", [req.params.id])).rows[0];
    if (!conversation) throw new HttpError(404, "Conversation not found.", "NOT_FOUND");
    const members = await pool.query(
      `SELECT u.id,u.username,u.display_name,u.avatar_url,u.status,cm.role,cm.joined_at
       FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id=$1`,
      [req.params.id]
    );
    res.json({ ...conversation, members: members.rows });
  } catch (error) { next(error); }
});

router.post("/:id/members", async (req, res, next) => {
  try {
    const conversation = await pool.query("SELECT type FROM conversations WHERE id=$1", [req.params.id]);
    if (!conversation.rows[0]) throw new HttpError(404, "Conversation not found.", "NOT_FOUND");
    if (conversation.rows[0].type === "group") await requireAdmin(req.params.id, req.user.id);
    else await requireMember(req.params.id, req.user.id);
    const userId = req.body.userId;
    if (!userId) throw new HttpError(400, "userId is required.", "VALIDATION_ERROR");
    await pool.query(
      "INSERT INTO conversation_members (conversation_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [req.params.id, userId]
    );
    res.status(201).json({ conversationId: req.params.id, userId });
  } catch (error) { next(error); }
});

router.delete("/:id/members/:userId", async (req, res, next) => {
  try {
    const conversation = await pool.query("SELECT type FROM conversations WHERE id=$1", [req.params.id]);
    if (!conversation.rows[0]) throw new HttpError(404, "Conversation not found.", "NOT_FOUND");
    if (conversation.rows[0].type === "group") await requireAdmin(req.params.id, req.user.id);
    else await requireMember(req.params.id, req.user.id);
    await pool.query("DELETE FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [req.params.id, req.params.userId]);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/:id/request/accept", requireAuth, async (req, res, next) => {
  try {
    await pool.query(
      "UPDATE message_requests SET status='accepted' WHERE conversation_id=$1 AND receiver_id=$2",
      [req.params.id, req.user.id]
    );
    await pool.query("UPDATE conversations SET request_status='accepted' WHERE id=$1", [req.params.id]);
    res.json({ accepted: true });
  } catch (error) { next(error); }
});

router.post("/:id/request/block", requireAuth, async (req, res, next) => {
  try {
    await pool.query(
      "UPDATE message_requests SET status='blocked' WHERE conversation_id=$1 AND receiver_id=$2",
      [req.params.id, req.user.id]
    );
    await pool.query("UPDATE conversations SET request_status='blocked' WHERE id=$1", [req.params.id]);
    res.json({ blocked: true });
  } catch (error) { next(error); }
});

module.exports = router;
