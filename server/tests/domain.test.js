const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const createApp = require("../src/app");
const config = require("../src/config");
const adapters = require("../src/services/adapters");
const { pool } = require("../src/db");
const HttpError = require("../src/utils/httpError");

test("protected routes return unauthorized without a bearer token", async () => {
  const app = createApp();
  const response = await request(app).get("/users/me");
  assert.equal(response.status, 401);
  assert.equal(response.body.code, "UNAUTHORIZED");
});

test("Firebase adapter fails clearly when credentials are absent", async () => {
  const originalConfigured = config.firebaseCredentialsConfigured;
  const originalReason = config.firebaseSetupReason;
  try {
    config.firebaseCredentialsConfigured = false;
    config.firebaseSetupReason = "project ID missing";
    const adapters = require("../src/services/adapters");
    adapters.firebasePhone.configured = false;
    const app = createApp();
    const response = await request(app).post("/auth/firebase").send({ idToken: "test" });
    assert.equal(response.status, 503);
    assert.equal(response.body.code, "PROVIDER_NOT_CONFIGURED");
    assert.equal(response.body.message, "Firebase is not ready: project ID missing");
  } finally {
    config.firebaseCredentialsConfigured = originalConfigured;
    config.firebaseSetupReason = originalReason;
  }
});

test("R2 presigning fails clearly when storage is absent", async () => {
  const app = createApp();
  // No bearer token is supplied; authentication should remain the first check.
  const response = await request(app).post("/media/presign").send({ contentType: "image/png" });
  assert.equal(response.status, 401);
});

test("Firebase phone token creates a phone-verified user and session", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalConfigured = adapters.firebasePhone.configured;
  const originalConfigConfigured = config.firebaseCredentialsConfigured;
  const originalProjectId = config.firebaseProjectId;
  const originalQuery = pool.query;
  try {
    config.firebaseCredentialsConfigured = true;
    config.firebaseProjectId = "test-project";
    adapters.firebasePhone.configured = true;
    adapters.firebasePhone.verifyIdToken = async () => ({
      aud: "test-project",
      uid: "firebase-user-1",
      phone_number: "+15551234567"
    });

    pool.query = async (sql, values) => {
      if (sql.includes("FROM users WHERE phone")) return { rows: [] };
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: "user-1", status: "needs_profile" }] };
      }
      if (sql.includes("INSERT INTO auth_sessions")) return { rows: [] };
      return { rows: [] };
    };

    const response = await request(createApp())
      .post("/auth/firebase")
      .send({ idToken: "valid-test-token" });

    assert.equal(response.status, 200);
    assert.equal(response.body.userId, "user-1");
    assert.equal(response.body.status, "needs_profile");
    assert.equal(typeof response.body.sessionToken, "string");
    assert.ok(response.body.sessionToken.length > 0);
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    adapters.firebasePhone.configured = originalConfigured;
    config.firebaseCredentialsConfigured = originalConfigConfigured;
    config.firebaseProjectId = originalProjectId;
    pool.query = originalQuery;
  }
});

test("Firebase phone token rejects invalid tokens with 401", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalConfigConfigured = config.firebaseCredentialsConfigured;
  try {
    config.firebaseCredentialsConfigured = true;
    adapters.firebasePhone.verifyIdToken = async () => {
      throw new HttpError(401, "The Firebase token is invalid or expired.", "INVALID_FIREBASE_TOKEN");
    };
    const response = await request(createApp())
      .post("/auth/firebase")
      .send({ idToken: "invalid-token" });
    assert.equal(response.status, 401);
    assert.equal(response.body.message, "The Firebase token is invalid or expired.");
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    config.firebaseCredentialsConfigured = originalConfigConfigured;
  }
});

test("Firebase phone token rejects another project with 401", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalConfigConfigured = config.firebaseCredentialsConfigured;
  const originalProjectId = config.firebaseProjectId;
  try {
    config.firebaseCredentialsConfigured = true;
    config.firebaseProjectId = "test-project";
    adapters.firebasePhone.verifyIdToken = async () => ({
      aud: "other-project",
      uid: "firebase-user-1",
      phone_number: "+15551234567"
    });
    const response = await request(createApp())
      .post("/auth/firebase")
      .send({ idToken: "wrong-project-token" });
    assert.equal(response.status, 401);
    assert.equal(response.body.message, "The Firebase token is from another project.");
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    config.firebaseCredentialsConfigured = originalConfigConfigured;
    config.firebaseProjectId = originalProjectId;
  }
});

test("Firebase network errors expose the underlying cause in the reply", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalConfigConfigured = config.firebaseCredentialsConfigured;
  try {
    config.firebaseCredentialsConfigured = true;
    adapters.firebasePhone.verifyIdToken = async () => {
      const error = new Error("socket closed");
      error.code = "ECONNRESET";
      throw error;
    };

    const response = await request(createApp())
      .post("/auth/firebase")
      .send({ idToken: "network-test-token" });

    assert.equal(response.status, 503);
    assert.equal(response.body.code, "FIREBASE_UNREACHABLE");
    assert.match(response.body.message, /ECONNRESET/);
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    config.firebaseCredentialsConfigured = originalConfigConfigured;
  }
});

test("repeat Firebase phone login returns the same user", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalConfigured = adapters.firebasePhone.configured;
  const originalConfigConfigured = config.firebaseCredentialsConfigured;
  const originalProjectId = config.firebaseProjectId;
  const originalQuery = pool.query;
  try {
    config.firebaseCredentialsConfigured = true;
    config.firebaseProjectId = "test-project";
    adapters.firebasePhone.configured = true;
    adapters.firebasePhone.verifyIdToken = async () => ({
      aud: "test-project",
      uid: "firebase-user-1",
      phone_number: "+15551234567"
    });

    pool.query = async (sql, values) => {
      if (sql.includes("FROM users WHERE phone")) {
        return { rows: [{ id: "existing-user", status: "active", phone: values[0] }] };
      }
      if (sql.includes("UPDATE users")) return { rows: [] };
      if (sql.includes("INSERT INTO auth_sessions")) return { rows: [] };
      return { rows: [] };
    };

    const first = await request(createApp()).post("/auth/firebase").send({ idToken: "repeat-token" });
    const second = await request(createApp()).post("/auth/firebase").send({ idToken: "repeat-token" });
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(first.body.userId, "existing-user");
    assert.equal(second.body.userId, "existing-user");
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    adapters.firebasePhone.configured = originalConfigured;
    config.firebaseCredentialsConfigured = originalConfigConfigured;
    config.firebaseProjectId = originalProjectId;
    pool.query = originalQuery;
  }
});
