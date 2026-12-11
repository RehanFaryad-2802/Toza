const config = require("../config");
const HttpError = require("../utils/httpError");
const https = require("https");
let firebaseAdmin;
let firebaseApp;
const FIREBASE_VERIFY_TIMEOUT_MS = 10000;

function getFirebaseAdmin() {
  if (firebaseAdmin) return firebaseAdmin;
  const appModule = require("firebase-admin/app");
  const authModule = require("firebase-admin/auth");
  firebaseAdmin = {
    apps: appModule.getApps(),
    app: appModule.getApp,
    initializeApp: appModule.initializeApp,
    cert: appModule.cert,
    getAuth: authModule.getAuth
  };
  return firebaseAdmin;
}

function initializeFirebaseAdmin() {
  if (firebaseApp) return firebaseApp;
  const admin = getFirebaseAdmin();
  if (firebaseAdmin.apps && firebaseAdmin.apps.length) {
    firebaseApp = admin.app();
    return firebaseApp;
  }

  let credential;
  if (config.firebaseInlineCredentials) {
    credential = admin.cert(JSON.parse(config.firebaseInlineCredentialsValue));
  } else {
    credential = admin.cert(config.firebaseServiceAccountPath);
  }
  firebaseApp = admin.initializeApp({
    credential,
    projectId: config.firebaseProjectId,
    httpAgent: new https.Agent({
      keepAlive: true,
      timeout: FIREBASE_VERIFY_TIMEOUT_MS
    })
  });
  return firebaseApp;
}

function networkCause(error) {
  const code = String(error && (error.cause && error.cause.code || error.errno || error.code) || "").trim();
  if (code) return code;
  if (error && typeof error.message === "string" && error.message.trim()) {
    return error.message.trim().slice(0, 200);
  }
  if (error && error.name) return error.name;
  return "UNKNOWN_NETWORK_ERROR";
}

function firebaseNetworkError(error) {
  const causeCode = networkCause(error);
  const httpError = new HttpError(
    503,
    `Firebase is unreachable. Cause: ${causeCode}.`,
    "FIREBASE_UNREACHABLE"
  );
  httpError.firebaseErrorCode = causeCode;
  return httpError;
}

const firebasePush = {
  configured: config.firebaseCredentialsConfigured,
  async send(_message) {
    if (!this.configured) {
      const detail = `Firebase is not ready: ${config.firebaseSetupReason}`;
      throw new HttpError(503, detail, "PROVIDER_NOT_CONFIGURED");
    }
  }
};

const r2Storage = {
  configured: Boolean(config.r2AccountId && config.r2Bucket && config.r2AccessKeyId && config.r2SecretAccessKey),
  async createUpload(_key, _contentType) {
    if (!this.configured) throw new HttpError(503, "R2 object storage is not configured.", "PROVIDER_NOT_CONFIGURED");
  },
  async createDownload(_key) {
    if (!this.configured) throw new HttpError(503, "R2 object storage is not configured.", "PROVIDER_NOT_CONFIGURED");
  }
};

const firebasePhone = {
  configured: config.firebaseCredentialsConfigured,
  async verifyIdToken(idToken) {
    if (!config.firebaseCredentialsConfigured) {
      const detail = `Firebase is not ready: ${config.firebaseSetupReason}`;
      throw new HttpError(503, detail, "PROVIDER_NOT_CONFIGURED");
    }
    if (typeof idToken !== "string" || !idToken.trim()) {
      throw new HttpError(401, "The Firebase token is invalid or expired.", "INVALID_FIREBASE_TOKEN");
    }

    let decoded;
    try {
      const admin = getFirebaseAdmin();
      initializeFirebaseAdmin();
      let timeout;
      const timeoutError = new Error("Firebase token verification timed out");
      timeoutError.code = "ETIMEDOUT";
      const verification = admin.getAuth(firebaseApp).verifyIdToken(idToken);
      const timeoutPromise = new Promise((_, reject) => {
        timeout = setTimeout(() => reject(timeoutError), FIREBASE_VERIFY_TIMEOUT_MS);
        timeout.unref();
      });
      try {
        decoded = await Promise.race([verification, timeoutPromise]);
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const code = String(error && error.code || "");
      if (code === "auth/id-token-expired" ||
          code === "auth/invalid-id-token" ||
          code === "auth/invalid-argument" ||
          code === "auth/argument-error") {
        throw new HttpError(401, "The Firebase token is invalid or expired.", "INVALID_FIREBASE_TOKEN");
      }
      if (code === "auth/user-disabled") {
        throw new HttpError(401, "The Firebase account is disabled.", "INVALID_FIREBASE_TOKEN");
      }
      if (code.includes("unavailable") || code.includes("network") || code.includes("deadline")) {
        throw firebaseNetworkError(error);
      }
      throw firebaseNetworkError(error);
    }

    if (!decoded || decoded.aud !== config.firebaseProjectId) {
      throw new HttpError(401, "The Firebase token is from another project.", "FIREBASE_PROJECT_MISMATCH");
    }
    const phone = decoded.phone_number || decoded.phoneNumber;
    if (!phone) {
      throw new HttpError(401, "No phone number is available in the Firebase token.", "PHONE_NOT_VERIFIED");
    }
    return decoded;
  },
  async sendCode(_phone) {
    if (!config.firebaseCredentialsConfigured) {
      const detail = `Firebase is not ready: ${config.firebaseSetupReason}`;
      throw new HttpError(503, detail, "PROVIDER_NOT_CONFIGURED");
    }
  }
};

const googleDrive = {
  configured: Boolean(config.googleDriveCredentials),
  async exportBackup(_data) {
    if (!this.configured) throw new HttpError(503, "Google Drive backup is not configured.", "PROVIDER_NOT_CONFIGURED");
  }
};

module.exports = { firebasePush, firebasePhone, r2Storage, googleDrive };
