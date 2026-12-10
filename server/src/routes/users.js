const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const HttpError = require("../utils/httpError");

const router = express.Router();
router.use(requireAuth);

router.get("/me", (req, res) => res.json(req.user));

router.patch("/me", async (req, res, next) => {
  try {
    const allowed = ["display_name", "status_message", "avatar_url"];
    const entries = allowed.filter((key) => Object.prototype.hasOwnProperty.call(req.body || {}, key));
    if (!entries.length) throw new HttpError(400, "No supported profile fields were supplied.", "VALIDATION_ERROR");
    if (entries.includes("display_name") && (!req.body.display_name || String(req.body.display_name).length > 100)) {
      throw new HttpError(400, "Display name must contain 1-100 characters.", "VALIDATION_ERROR");
    }
    const sets = entries.map((key, index) => `${key}=$${index + 1}`).join(", ");
    const values = entries.map((key) => req.body[key]);
    values.push(req.user.id);
    const result = await pool.query(
      `UPDATE users SET ${sets}, updated_at=CURRENT_TIMESTAMP WHERE id=$${values.length}
       RETURNING id, username, display_name, email, avatar_url, status, status_message, created_at, updated_at`,
      values
    );
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

router.get("/search", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 40);
    if (!q) throw new HttpError(400, "A search query is required.", "VALIDATION_ERROR");
    const result = await pool.query(
      `SELECT id, username, display_name, avatar_url, status, status_message
       FROM users WHERE (username ILIKE $1 OR display_name ILIKE $1) AND id<>$2
       ORDER BY username LIMIT 20`,
      [`%${q}%`, req.user.id]
    );
    res.json({ users: result.rows });
  } catch (error) { next(error); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, username, display_name, avatar_url, status, status_message, created_at FROM users WHERE id=$1",
      [req.params.id]
    );
    if (!result.rows[0]) throw new HttpError(404, "User not found.", "NOT_FOUND");
    res.json(result.rows[0]);
  } catch (error) { next(error); }
});

module.exports = router;
