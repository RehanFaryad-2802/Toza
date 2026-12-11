const crypto = require("crypto");
const argon2 = require("argon2");
const { pool } = require("../db");
const config = require("../config");
const HttpError = require("../utils/httpError");

async function hashPassword(password) {
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  return { salt: null, hash };
}

function createToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function tokenHash(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function register({ username, displayName, email, password }) {
  username = String(username || "").trim().toLowerCase();
  displayName = String(displayName || "").trim();
  email = email ? String(email).trim().toLowerCase() : null;
  if (!/^[a-z0-9_.-]{3,40}$/.test(username)) throw new HttpError(400, "Username must be 3-40 characters using letters, numbers, dots, underscores or hyphens.", "VALIDATION_ERROR");
  if (!displayName || displayName.length > 100) throw new HttpError(400, "A display name is required.", "VALIDATION_ERROR");
  if (typeof password !== "string" || password.length < 8) throw new HttpError(400, "Password must be at least 8 characters.", "VALIDATION_ERROR");
  const passwordHash = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "INSERT INTO users (username, display_name, email, password_hash, password_salt) VALUES ($1,$2,$3,$4,$5) RETURNING id, username, display_name, email, avatar_url, status, status_message, created_at",
      [username, displayName, email, passwordHash.hash, passwordHash.salt]
    );
    const user = result.rows[0];
    const token = createToken();
    await client.query(
      "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1,$2,$3)",
      [user.id, tokenHash(token), new Date(Date.now() + config.sessionTtlMs)]
    );
    await client.query("COMMIT");
    return { token, user };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") throw new HttpError(409, "That username or email is already in use.", "CONFLICT");
    throw error;
  } finally {
    client.release();
  }
}

async function login({ username, email, password }) {
  if (typeof password !== "string") throw new HttpError(400, "Password is required.", "VALIDATION_ERROR");
  const identity = String(username || email || "").trim().toLowerCase();
  if (!identity) throw new HttpError(400, "Username or email is required.", "VALIDATION_ERROR");
  const result = await pool.query(
    "SELECT * FROM users WHERE username=$1 OR email=$2",
    [identity, identity]
  );
  const user = result.rows[0];
  if (!user || !user.password_salt || !user.password_hash) throw new HttpError(401, "Invalid username or password.", "INVALID_CREDENTIALS");
  let valid = false;
  try { valid = await argon2.verify(user.password_hash, password); } catch {}
  if (!valid) throw new HttpError(401, "Invalid username or password.", "INVALID_CREDENTIALS");
  const token = createToken();
  await pool.query("INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1,$2,$3)", [user.id, tokenHash(token), new Date(Date.now() + config.sessionTtlMs)]);
  delete user.password_hash;
  delete user.password_salt;
  return { token, user };
}

async function firebaseLogin(decoded) {
  const phone = String(decoded && (decoded.phone_number || decoded.phoneNumber) || "").trim();
  if (!phone) throw new HttpError(401, "No phone number is available in the Firebase token.", "PHONE_NOT_VERIFIED");

  const existing = await pool.query(
    "SELECT id, username, display_name, email, avatar_url, status, status_message, phone, phone_verified, firebase_uid, created_at FROM users WHERE phone=$1 LIMIT 1",
    [phone]
  );

  let user = existing.rows[0];
  if (!user) {
    const randomPart = crypto.randomBytes(12).toString("base64url");
    const created = await pool.query(
      `INSERT INTO users (username, display_name, phone, phone_verified, firebase_uid, status)
       VALUES ($1,$2,$3,true,$4,'needs_profile')
       RETURNING id, username, display_name, email, avatar_url, status, status_message, phone, phone_verified, firebase_uid, created_at`,
      [`phone_${randomPart}`, "Phone User", phone, String(decoded.uid || "")]
    );
    user = created.rows[0];
  } else {
    await pool.query(
      "UPDATE users SET phone_verified=true, firebase_uid=COALESCE(firebase_uid,$2), updated_at=CURRENT_TIMESTAMP WHERE id=$1",
      [user.id, String(decoded.uid || "")]
    );
  }

  const sessionToken = createToken();
  await pool.query(
    "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1,$2,$3)",
    [user.id, tokenHash(sessionToken), new Date(Date.now() + config.sessionTtlMs)]
  );
  return { userId: user.id, status: user.status, sessionToken };
}

async function authenticate(token) {
  if (!token) throw new HttpError(401, "Authentication is required.", "UNAUTHORIZED");
  const result = await pool.query(
    `SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.status, u.status_message, u.created_at
     FROM auth_sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at > CURRENT_TIMESTAMP`,
    [tokenHash(token)]
  );
  if (!result.rows[0]) throw new HttpError(401, "Authentication is invalid or expired.", "UNAUTHORIZED");
  return result.rows[0];
}

async function logout(token) {
  if (token) await pool.query("DELETE FROM auth_sessions WHERE token_hash=$1", [tokenHash(token)]);
}

async function logoutAll(userId) {
  if (!userId) throw new HttpError(400, "User is required.", "VALIDATION_ERROR");
  await pool.query("DELETE FROM auth_sessions WHERE user_id=$1", [userId]);
}

module.exports = { register, login, firebaseLogin, authenticate, logout, logoutAll, createToken, tokenHash, hashPassword };
