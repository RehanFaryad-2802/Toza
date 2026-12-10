const express = require("express");
const { pool } = require("../db");
const { requireAuth } = require("../middleware/auth");
const { firebasePush } = require("../services/adapters");
const HttpError = require("../utils/httpError");

const router = express.Router();
router.use(requireAuth);

router.put("/push-token", async (req, res, next) => {
  try {
    const token = String(req.body.token || "").trim();
    const platform = ["android", "ios", "web"].includes(req.body.platform) ? req.body.platform : null;
    if (!token || token.length > 500 || !platform) throw new HttpError(400, "A valid push token and platform are required.", "VALIDATION_ERROR");
    await pool.query(
      `INSERT INTO push_tokens (user_id,token,platform) VALUES ($1,$2,$3)
       ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, platform=EXCLUDED.platform`,
      [req.user.id, token, platform]
    );
    res.status(201).json({ registered: true });
  } catch (error) { next(error); }
});

router.delete("/push-token", async (req, res, next) => {
  try {
    await pool.query("DELETE FROM push_tokens WHERE user_id=$1 AND token=$2", [req.user.id, String(req.body.token || "")]);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/test", async (req, res, next) => {
  try {
    await firebasePush.send({ userId: req.user.id, body: "Test notification" });
    res.json({ sent: true });
  } catch (error) { next(error); }
});

module.exports = router;
