const dotenv = require("dotenv");

dotenv.config();

function positiveInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

module.exports = {
  port: positiveInteger(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/tazo",
  rateLimitRequests: positiveInteger(process.env.RATE_LIMIT_REQUESTS, 100),
  rateLimitWindowMs: positiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 60000),
  logLevel: process.env.LOG_LEVEL || "info",
  sessionTtlMs: positiveInteger(process.env.SESSION_TTL_MS, 30 * 24 * 60 * 60 * 1000),
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || "",
  firebaseCredentials: process.env.FIREBASE_CREDENTIALS || "",
  r2AccountId: process.env.R2_ACCOUNT_ID || "",
  r2Bucket: process.env.R2_BUCKET || "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  googleDriveCredentials: process.env.GOOGLE_DRIVE_CREDENTIALS || ""
};
