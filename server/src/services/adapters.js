const config = require("../config");
const HttpError = require("../utils/httpError");

const firebasePush = {
  configured: Boolean(config.firebaseCredentials && config.firebaseProjectId),
  async send(_message) {
    if (!this.configured) throw new HttpError(503, "Firebase push notifications are not configured.", "PROVIDER_NOT_CONFIGURED");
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
  configured: Boolean(config.firebaseCredentials && config.firebaseProjectId),
  async verifyIdToken(_idToken) {
    if (!this.configured) throw new HttpError(503, "Firebase phone verification is not configured.", "PROVIDER_NOT_CONFIGURED");
    throw new HttpError(501, "Firebase phone verification is not implemented.", "NOT_IMPLEMENTED");
  },
  async sendCode(_phone) {
    if (!this.configured) throw new HttpError(503, "Firebase SMS is not configured.", "PROVIDER_NOT_CONFIGURED");
  }
};

const googleDrive = {
  configured: Boolean(config.googleDriveCredentials),
  async exportBackup(_data) {
    if (!this.configured) throw new HttpError(503, "Google Drive backup is not configured.", "PROVIDER_NOT_CONFIGURED");
  }
};

module.exports = { firebasePush, firebasePhone, r2Storage, googleDrive };
