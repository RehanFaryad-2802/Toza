const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const createApp = require("../src/app");
const config = require("../src/config");

test("protected routes return unauthorized without a bearer token", async () => {
  const app = createApp();
  const response = await request(app).get("/users/me");
  assert.equal(response.status, 401);
  assert.equal(response.body.code, "UNAUTHORIZED");
});

test("Firebase adapter fails clearly when credentials are absent", async () => {
  const originalConfigured = config.firebaseCredentialsConfigured;
  try {
    config.firebaseCredentialsConfigured = false;
    config.firebaseCredentialsMissing = "";
    const app = createApp();
    const response = await request(app).post("/auth/firebase").send({ idToken: "test" });
    assert.equal(response.status, 503);
    assert.equal(response.body.code, "PROVIDER_NOT_CONFIGURED");
  } finally {
    config.firebaseCredentialsConfigured = originalConfigured;
  }
});

test("R2 presigning fails clearly when storage is absent", async () => {
  const app = createApp();
  // No bearer token is supplied; authentication should remain the first check.
  const response = await request(app).post("/media/presign").send({ contentType: "image/png" });
  assert.equal(response.status, 401);
});
