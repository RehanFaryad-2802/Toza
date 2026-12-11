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
let firebaseInlineCredentialsValue = "";
let firebaseAdminInstalled = true;

try {
  require.resolve("firebase-admin");
} catch {
  firebaseAdminInstalled = false;
}

if (firebaseServiceAccountSetting) {
  if (firebaseServiceAccountSetting.trim().startsWith("{")) {
    firebaseInlineCredentials = true;
    firebaseInlineCredentialsValue = firebaseServiceAccountSetting.trim();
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
  firebaseAdminInstalled &&
  Boolean(firebaseProjectId) &&
  Boolean(firebaseServiceAccountPath || firebaseInlineCredentials);

let firebaseSetupReason = "";
if (!firebaseAdminInstalled) {
  firebaseSetupReason = "package missing";
} else if (!firebaseProjectId) {
  firebaseSetupReason = "project ID missing";
} else if (!firebaseServiceAccountPath && firebaseInlineCredentials) {
  firebaseSetupReason = "";
} else if (firebaseCredentialsMissing) {
  firebaseSetupReason = `key file not found at ${firebaseCredentialsMissing}`;
} else if (!firebaseServiceAccountPath) {
  const expectedPath = firebaseServiceAccountSetting
    ? path.resolve(projectRoot, firebaseServiceAccountSetting)
    : path.join(projectRoot, "server", "firebase-service-account.json");
  firebaseSetupReason = `key file not found at ${expectedPath}`;
}

const firebaseKeyStatus = firebaseServiceAccountPath
  ? `found at ${firebaseServiceAccountPath}`
  : firebaseCredentialsMissing
    ? `not found at ${firebaseCredentialsMissing}`
    : firebaseInlineCredentials
      ? "inline credentials found"
      : `not found at ${firebaseServiceAccountSetting ? path.resolve(projectRoot, firebaseServiceAccountSetting) : path.join(projectRoot, "server", "firebase-service-account.json")}`;

console.log(
  `Firebase setup: firebase-admin=${firebaseAdminInstalled ? "installed" : "missing"}, ` +
  `key file=${firebaseKeyStatus}, project ID=${firebaseProjectId ? "read" : "missing"}`
);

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
  firebaseInlineCredentials,
  firebaseInlineCredentialsValue,
  firebaseCredentialsConfigured,
  firebaseAdminInstalled,
  firebaseSetupReason,
  r2AccountId: process.env.R2_ACCOUNT_ID || "",
  r2Bucket: process.env.R2_BUCKET || "",
  r2AccessKeyId: process.env.R2_ACCESS_KEY_ID || "",
  r2SecretAccessKey: process.env.R2_SECRET_ACCESS_KEY || "",
  googleDriveCredentials: process.env.GOOGLE_DRIVE_CREDENTIALS || ""
};
