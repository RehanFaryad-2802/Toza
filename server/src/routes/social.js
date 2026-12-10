const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const HttpError = require("../utils/httpError");

const router = express.Router();

router.get("/contacts", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT u.id,u.username,u.display_name,u.avatar_url,u.status,u.status_message
       FROM contacts c JOIN users u ON u.id=c.contact_id WHERE c.owner_id=$1 ORDER BY u.username`,
      [req.user.id]
    );
    res.json({ contacts: result.rows });
  } catch (error) { next(error); }
});

router.post("/contacts", requireAuth, async (req, res, next) => {
  try {
    if (!req.body.contactId) throw new HttpError(400, "contactId is required.", "VALIDATION_ERROR");
    await pool.query("INSERT INTO contacts (owner_id,contact_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.user.id, req.body.contactId]);
    res.status(201).json({ contactId: req.body.contactId });
  } catch (error) { next(error); }
});

router.delete("/contacts/:id", requireAuth, async (req, res, next) => {
  try {
    await pool.query("DELETE FROM contacts WHERE owner_id=$1 AND contact_id=$2", [req.user.id, req.params.id]);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/blocks", requireAuth, async (req, res, next) => {
  try {
    if (!req.body.userId) throw new HttpError(400, "userId is required.", "VALIDATION_ERROR");
    await pool.query("INSERT INTO blocks (blocker_id,blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [req.user.id, req.body.userId]);
    res.status(201).json({ blocked: true });
  } catch (error) { next(error); }
});

router.delete("/blocks/:id", requireAuth, async (req, res, next) => {
  try {
    await pool.query("DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2", [req.user.id, req.params.id]);
    res.status(204).end();
  } catch (error) { next(error); }
});

module.exports = router;
