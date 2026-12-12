const express = require("express");
const auth = require("../services/auth");
const { requireAuth, bearerToken } = require("../middleware/auth");
const HttpError = require("../utils/httpError");
const config = require("../config");
const { normalizePhone, validUsername, validPassword } = require("../utils/run1Validation");
const { pool } = require("../db");
const { firebasePhone } = require("../services/adapters");

const router = express.Router();

router.post("/register", async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim();
    if (!validUsername(username)) throw new HttpError(400, "Username must be 3-20 characters using letters, numbers or underscores.", "VALIDATION_ERROR");
    if (!validPassword(req.body.password)) throw new HttpError(400, "Password must be at least 8 characters.", "VALIDATION_ERROR");
    const result = await auth.register({ ...(req.body || {}), username });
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
    if (req.body && req.body.allDevices) {
      await auth.logoutAll(req.user.id);
      return res.status(204).end();
    }
    await auth.logout(req.token);
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/firebase", async (req, res, next) => {
  try {
    if (!config.firebaseCredentialsConfigured) {
      throw new HttpError(503, `Firebase is not ready: ${config.firebaseSetupReason}`, "PROVIDER_NOT_CONFIGURED");
    }
    const idToken = typeof req.body.idToken === "string" ? req.body.idToken : "";
    if (!idToken) throw new HttpError(400, "idToken is required.", "VALIDATION_ERROR");
    try {
      const decoded = await firebasePhone.verifyIdToken(idToken);
      if (decoded && decoded.aud && decoded.aud !== config.firebaseProjectId) {
        throw new HttpError(401, "The Firebase token is from another project.", "FIREBASE_PROJECT_MISMATCH");
      }
      res.json(await auth.firebaseLogin(decoded));
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const code = String(error && error.code || "");
      if (code === "auth/id-token-expired" ||
          code === "auth/invalid-id-token" ||
          code === "auth/invalid-argument" ||
          code === "auth/argument-error") {
        throw new HttpError(401, "The Firebase token is invalid or expired.", "INVALID_FIREBASE_TOKEN");
      }
      if (code === "ENOTFOUND" || code === "ETIMEDOUT" || code === "ECONNRESET" ||
          code === "ECONNREFUSED" || code === "EAI_AGAIN" || code === "UND_ERR_CONNECT_TIMEOUT" ||
          code.includes("unavailable") || code.includes("network") || code.includes("deadline")) {
        const networkError = new HttpError(
          503,
          `Firebase is unreachable. Cause: ${code}.`,
          "FIREBASE_UNREACHABLE"
        );
        networkError.firebaseErrorCode = code;
        throw networkError;
      }
      throw error;
    }
  } catch (error) { next(error); }
});

router.post("/phone-code", async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!phone) throw new HttpError(400, "A phone number is required.", "VALIDATION_ERROR");
    if (!config.firebaseCredentialsConfigured) {
      throw new HttpError(503, `Firebase is not ready: ${config.firebaseSetupReason}`, "PROVIDER_NOT_CONFIGURED");
    }
    const existing = await pool.query("SELECT id FROM users WHERE phone=$1 LIMIT 1", [phone]);
    if (existing.rows[0]) {
      throw new HttpError(409, "This number is already registered. Log in or use Forgot password.", "PHONE_REGISTERED");
    }
    await firebasePhone.sendCode(phone);
    await pool.query(
      "INSERT INTO phone_code_requests (phone,purpose) VALUES ($1,'signup')",
      [phone]
    );
    res.status(204).end();
  } catch (error) { next(error); }
});

router.post("/forgot-password/code", async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    if (!phone) throw new HttpError(400, "A phone number is required.", "VALIDATION_ERROR");
    const existing = await pool.query("SELECT id FROM users WHERE phone=$1 LIMIT 1", [phone]);
    if (existing.rows[0]) await firebasePhone.sendCode(phone);
    res.json({ message: "If this phone is registered, a verification code has been sent." });
  } catch (error) { next(error); }
});

router.post("/forgot-password/reset", async (req, res, next) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const idToken = String(req.body.idToken || "");
    if (!phone || !idToken) throw new HttpError(400, "Phone and verification token are required.", "VALIDATION_ERROR");
    if (!validPassword(req.body.password)) throw new HttpError(400, "Password must be at least 8 characters.", "VALIDATION_ERROR");
    const decoded = await firebasePhone.verifyIdToken(idToken);
    const verifiedPhone = normalizePhone(decoded && (decoded.phone_number || decoded.phoneNumber));
    if (!verifiedPhone || verifiedPhone !== phone) {
      throw new HttpError(403, "The Firebase verification does not match this phone number.", "PHONE_VERIFICATION_MISMATCH");
    }
    const passwordHash = await auth.hashPassword(req.body.password);
    const result = await pool.query(
      "UPDATE users SET password_hash=$1,password_salt=$2,updated_at=CURRENT_TIMESTAMP WHERE phone=$3",
      [passwordHash.hash, null, phone]
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, "No account is registered for this phone number.", "NOT_FOUND");
    }
    res.json({ message: "Password updated." });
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
