const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const HttpError = require("../utils/httpError");
const { searchAllowed } = require("../utils/run1Validation");

const router = express.Router();
router.use(requireAuth);

router.get("/me", (req, res) => res.json(req.user));

router.get("/me/devices", async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id,device_id,name,last_used_at FROM devices WHERE user_id=$1 ORDER BY last_used_at DESC",
      [req.user.id]
    );
    res.json({ devices: result.rows });
  } catch (error) { next(error); }
});

router.delete("/me/devices/:id", async (req, res, next) => {
  try {
    await pool.query("DELETE FROM devices WHERE id=$1 AND user_id=$2", [req.params.id, req.user.id]);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.patch("/me", async (req, res, next) => {
  try {
    const allowed = [
      "display_name", "status_message", "avatar_url", "about",
      "last_seen_visibility", "avatar_visibility", "about_visibility", "search_visibility"
    ];
    const entries = allowed.filter((key) => Object.prototype.hasOwnProperty.call(req.body || {}, key));
    if (!entries.length) throw new HttpError(400, "No supported profile fields were supplied.", "VALIDATION_ERROR");
    if (entries.includes("display_name") && (!req.body.display_name || String(req.body.display_name).length > 100)) {
      throw new HttpError(400, "Display name must contain 1-100 characters.", "VALIDATION_ERROR");
    }
    if (entries.includes("about") && String(req.body.about || "").length > 140) {
      throw new HttpError(400, "About must be 140 characters or fewer.", "VALIDATION_ERROR");
    }
    const choices = ["everyone", "contacts", "nobody"];
    for (const key of ["last_seen_visibility", "avatar_visibility", "about_visibility"]) {
      if (entries.includes(key) && !choices.includes(req.body[key])) {
        throw new HttpError(400, "Privacy value must be everyone, contacts or nobody.", "VALIDATION_ERROR");
      }
    }
    if (entries.includes("search_visibility") && !["everyone", "contacts", "nobody"].includes(req.body.search_visibility)) {
      throw new HttpError(400, "Search privacy must be everyone, contacts or nobody.", "VALIDATION_ERROR");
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
    if (!searchAllowed(q)) throw new HttpError(400, "Search text must contain at least 3 characters.", "VALIDATION_ERROR");
    const result = await pool.query(
      `SELECT u.id, u.username, u.display_name, u.avatar_url
       FROM users u
       WHERE u.id<>$2
         AND u.search_visibility<> 'nobody'
         AND (
           u.search_visibility='everyone'
           OR (u.search_visibility='contacts' AND EXISTS (
             SELECT 1 FROM contacts c WHERE c.owner_id=u.id AND c.contact_id=$2
           ))
         )
         AND (
           u.username=$3
           OR (
             u.created_at <= CURRENT_TIMESTAMP - INTERVAL '7 days'
             AND (SELECT COUNT(DISTINCT activity_date) FROM account_activity aa
                  WHERE aa.user_id=u.id) >= 3
           )
         )
         AND (u.username ILIKE $1 OR u.display_name ILIKE $1)
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_id=$2 AND b.blocked_id=u.id)
              OR (b.blocker_id=u.id AND b.blocked_id=$2)
         )
       ORDER BY u.username LIMIT 20`,
      [`%${q}%`, req.user.id, q.toLowerCase()]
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
