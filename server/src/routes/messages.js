const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const HttpError = require("../utils/httpError");
const { validUuid } = require("../utils/run1Validation");

const router = express.Router();

async function requireMember(conversationId, userId) {
  const result = await pool.query("SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2", [conversationId, userId]);
  if (!result.rows[0]) throw new HttpError(403, "You are not a member of this conversation.", "FORBIDDEN");
}

router.get("/conversations/:conversationId/messages", requireAuth, async (req, res, next) => {
  try {
    await requireMember(req.params.conversationId, req.user.id);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 30);
    const before = req.query.before ? new Date(String(req.query.before)) : null;
    if (before && Number.isNaN(before.getTime())) throw new HttpError(400, "before must be an ISO timestamp.", "VALIDATION_ERROR");
    const result = before
      ? await pool.query(
          `SELECT * FROM messages WHERE conversation_id=$1 AND created_at<$2 AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT $3`, [req.params.conversationId, before.toISOString(), limit])
      : await pool.query(
          `SELECT * FROM messages WHERE conversation_id=$1 AND deleted_at IS NULL
           ORDER BY created_at DESC LIMIT $2`, [req.params.conversationId, limit]);
    res.json({ messages: result.rows.reverse(), nextBefore: result.rows.length ? result.rows[result.rows.length - 1].created_at : null });
  } catch (error) { next(error); }
});

router.post("/conversations/:conversationId/messages", requireAuth, async (req, res, next) => {
  try {
    await requireMember(req.params.conversationId, req.user.id);
    const request = await pool.query(
      "SELECT status,last_sender_message_at FROM message_requests WHERE conversation_id=$1 AND sender_id=$2 LIMIT 1",
      [req.params.conversationId, req.user.id]
    );
    if (request.rows[0] && request.rows[0].status === "blocked") {
      throw new HttpError(403, "This message request was blocked.", "FORBIDDEN");
    }
    if (request.rows[0] && request.rows[0].status === "pending") {
      const last = request.rows[0].last_sender_message_at;
      if (last && new Date(last).getTime() > Date.now() - 24 * 60 * 60 * 1000) {
        throw new HttpError(429, "You can send one message per day in this request.", "REQUEST_LIMIT");
      }
      await pool.query(
        "UPDATE message_requests SET last_sender_message_at=CURRENT_TIMESTAMP WHERE conversation_id=$1 AND sender_id=$2",
        [req.params.conversationId, req.user.id]
      );
    }
    if (req.body.clientUuid && !validUuid(req.body.clientUuid)) {
      throw new HttpError(400, "clientUuid must be a UUID.", "VALIDATION_ERROR");
    }
    if (req.body.clientUuid) {
      const duplicate = await pool.query(
        "SELECT * FROM messages WHERE client_uuid=$1 LIMIT 1",
        [req.body.clientUuid]
      );
      if (duplicate.rows[0]) return res.status(200).json(duplicate.rows[0]);
    }
    const body = typeof req.body.body === "string" ? req.body.body.trim() : "";
    if (!body || body.length > 8000) throw new HttpError(400, "Message body must contain 1-8000 characters.", "VALIDATION_ERROR");
    if (req.body.messageType && req.body.messageType !== "text") {
      throw new HttpError(400, "Only text messages are supported.", "VALIDATION_ERROR");
    }
    if (req.body.mediaUrl || req.body.replyToId) {
      throw new HttpError(400, "Only text messages are supported.", "VALIDATION_ERROR");
    }
    const messageType = "text";
    const result = await pool.query(
      `INSERT INTO messages (conversation_id,sender_id,body,message_type,media_url,reply_to_id,client_uuid)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.params.conversationId, req.user.id, body, messageType, req.body.mediaUrl || null, req.body.replyToId || null, req.body.clientUuid || null]
    );
    await pool.query("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [req.params.conversationId]);
    if (req.app.locals.io) {
      req.app.locals.io.to(`conversation:${req.params.conversationId}`).emit("message.created", result.rows[0]);
    }
    res.status(201).json(result.rows[0]);
  } catch (error) { next(error); }
});

router.patch("/messages/:id", requireAuth, async (req, res, next) => {
  try {
    const body = typeof req.body.body === "string" ? req.body.body.trim() : "";
    if (!body || body.length > 8000) throw new HttpError(400, "Message body must contain 1-8000 characters.", "VALIDATION_ERROR");
    const result = await pool.query(
      `UPDATE messages SET body=$1,edited_at=CURRENT_TIMESTAMP
       WHERE id=$2 AND sender_id=$3 AND deleted_at IS NULL
         AND created_at >= CURRENT_TIMESTAMP - INTERVAL '15 minutes'
       RETURNING *`,
      [body, req.params.id, req.user.id]
    );
    if (!result.rows[0]) throw new HttpError(404, "Message not found or cannot be edited.", "NOT_FOUND");
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

router.delete("/messages/:id", requireAuth, async (req, res, next) => {
  try {
    if (req.query.everyone === "true") {
      const result = await pool.query(
        `UPDATE messages SET deleted_for_everyone_at=CURRENT_TIMESTAMP
         WHERE id=$1 AND sender_id=$2 AND deleted_at IS NULL
           AND created_at >= CURRENT_TIMESTAMP - INTERVAL '48 hours'
         RETURNING id`,
        [req.params.id, req.user.id]
      );
      if (!result.rows[0]) throw new HttpError(404, "Message cannot be deleted for everyone.", "NOT_FOUND");
      return res.status(204).end();
    }
    const result = await pool.query(
      "UPDATE messages SET deleted_at=CURRENT_TIMESTAMP WHERE id=$1 AND sender_id=$2 AND deleted_at IS NULL RETURNING id",
      [req.params.id, req.user.id]
    );
    if (!result.rows[0]) throw new HttpError(404, "Message not found or cannot be deleted.", "NOT_FOUND");
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/conversations/:conversationId/read", requireAuth, async (req, res, next) => {
  try {
    await requireMember(req.params.conversationId, req.user.id);
    await pool.query(
      "UPDATE conversation_members SET last_read_at=CURRENT_TIMESTAMP WHERE conversation_id=$1 AND user_id=$2",
      [req.params.conversationId, req.user.id]
    );
    await pool.query(
      `INSERT INTO message_receipts (message_id,user_id,read_at)
       SELECT id,$2,CURRENT_TIMESTAMP FROM messages
       WHERE conversation_id=$1 AND sender_id<>$2 AND deleted_at IS NULL
       ON CONFLICT (message_id,user_id) DO UPDATE SET read_at=CURRENT_TIMESTAMP`,
      [req.params.conversationId, req.user.id]
    );
    res.status(204).end();
  } catch (error) { next(error); }
});

module.exports = router;
