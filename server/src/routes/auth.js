const express = require("express");
const auth = require("../services/auth");
const { requireAuth, bearerToken } = require("../middleware/auth");
const HttpError = require("../utils/httpError");
const config = require("../config");

const router = express.Router();

router.post("/register", async (req, res, next) => {
  try {
    const result = await auth.register(req.body || {});
    res.status(201).json(result);
  } catch (error) { next(error); }
});

router.post("/login", async (req, res, next) => {
  try {
    res.json(await auth.login(req.body || {}));
  } catch (error) { next(error); }
});

router.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await auth.logout(req.token);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/firebase", async (req, res, next) => {
  try {
    if (!config.firebaseCredentials || !config.firebaseProjectId) {
      throw new HttpError(503, "Firebase authentication is not configured.", "PROVIDER_NOT_CONFIGURED");
    }
    if (!req.body.idToken) throw new HttpError(400, "idToken is required.", "VALIDATION_ERROR");
    res.status(501).json({ message: "Firebase token verification adapter is not implemented.", code: "NOT_IMPLEMENTED" });
  } catch (error) { next(error); }
});

router.post("/refresh", async (req, res, next) => {
  try {
    const token = bearerToken(req);
    await auth.authenticate(token);
    res.status(501).json({ message: "Refresh tokens are not separate from session tokens.", code: "NOT_IMPLEMENTED" });
  } catch (error) { next(error); }
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

module.exports = router;
