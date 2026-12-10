const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const { googleDrive } = require("../services/adapters");
const HttpError = require("../utils/httpError");

const router = express.Router();
router.use(requireAuth);

router.get("/export", async (req, res, next) => {
  try {
    const [profile, conversations, messages] = await Promise.all([
      pool.query("SELECT id,username,display_name,email,avatar_url,status_message,created_at FROM users WHERE id=$1", [req.user.id]),
      pool.query("SELECT c.* FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE cm.user_id=$1", [req.user.id]),
      pool.query("SELECT * FROM messages WHERE sender_id=$1", [req.user.id])
    ]);
    res.json({ exportedAt: new Date().toISOString(), profile: profile.rows[0], conversations: conversations.rows, messages: messages.rows });
  } catch (error) { next(error); }
});

router.post("/drive", async (req, res, next) => {
  try {
    await googleDrive.exportBackup({ userId: req.user.id });
    res.json({ backedUp: true });
  } catch (error) { next(error); }
});

module.exports = router;
