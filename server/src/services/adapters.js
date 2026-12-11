const config = require("../config");
const HttpError = require("../utils/httpError");
let firebaseAdmin;
let firebaseApp;

function getFirebaseAdmin() {
  if (firebaseAdmin) return firebaseAdmin;
  firebaseAdmin = require("firebase-admin");
  return firebaseAdmin;
}

function initializeFirebaseAdmin() {
  if (firebaseApp) return firebaseApp;
  const admin = getFirebaseAdmin();
  if (admin.apps && admin.apps.length) {
    firebaseApp = admin.app();
    return firebaseApp;
  }

  let credential;
  if (config.firebaseInlineCredentials) {
    credential = admin.credential.cert(JSON.parse(config.firebaseInlineCredentialsValue));
  } else {
    credential = admin.credential.cert(config.firebaseServiceAccountPath);
  }
  firebaseApp = admin.initializeApp({ credential });
  return firebaseApp;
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
      decoded = await admin.auth().verifyIdToken(idToken);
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
        throw new HttpError(503, "Firebase is unreachable.", "FIREBASE_UNREACHABLE");
      }
      throw new HttpError(503, "Firebase is unreachable.", "FIREBASE_UNREACHABLE");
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
