const dotenv = require("dotenv");
const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..", "..");
dotenv.config({ path: path.join(projectRoot, ".env") });

const firebaseProjectId = process.env.FIREBASE_PROJECT_ID || "";
const firebaseServiceAccountSetting =
  process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
  process.env.FIREBASE_CREDENTIALS ||
  "";

let firebaseServiceAccountPath = "";
let firebaseCredentialsMissing = "";
let firebaseInlineCredentials = false;

if (firebaseServiceAccountSetting) {
  if (firebaseServiceAccountSetting.trim().startsWith("{")) {
    firebaseInlineCredentials = true;
  } else {
    const resolved = path.resolve(projectRoot, firebaseServiceAccountSetting);
    if (fs.existsSync(resolved)) {
      firebaseServiceAccountPath = resolved;
    } else {
      firebaseCredentialsMissing = resolved;
    }
  }
}

const firebaseCredentialsConfigured =
  Boolean(firebaseProjectId && (firebaseServiceAccountPath || firebaseInlineCredentials));

if (firebaseCredentialsConfigured) {
  console.log(`Firebase credentials loaded for project ${firebaseProjectId}`);
} else if (firebaseCredentialsMissing) {
  console.log(firebaseCredentialsMissing);
}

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
  projectRoot,
  firebaseProjectId,
  firebaseCredentials: firebaseServiceAccountPath,
  firebaseServiceAccountPath,
  firebaseCredentialsMissing,
  firebaseCredentialsConfigured,
  r2AccountId: process.env.R2_ACCOUNT_ID || "",
  r2Bucket: process.env.R2_BUCKET || "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  googleDriveCredentials: process.env.GOOGLE_DRIVE_CREDENTIALS || ""
};
