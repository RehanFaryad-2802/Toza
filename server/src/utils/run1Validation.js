function normalizePhone(phone) {
  return String(phone || "").replace(/[^\d+]/g, "").slice(0, 32);
}

function validUsername(username) {
  return /^[A-Za-z0-9_]{3,20}$/.test(String(username || ""));
}

function validPassword(password) {
  return typeof password === "string" && password.length >= 8;
}

function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}

function searchAllowed(q) {
  return typeof q === "string" && q.trim().length >= 3;
}

function loginLocked(lockedUntil, failedCount) {
  return failedCount >= 5 && lockedUntil && new Date(lockedUntil).getTime() > Date.now();
}

module.exports = { normalizePhone, validUsername, validPassword, validUuid, searchAllowed, loginLocked };
