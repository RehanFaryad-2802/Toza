const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const createApp = require("../src/app");

test("health endpoint returns 200 and database status", async () => {
  const app = createApp();
  const response = await request(app).get("/health");

  assert.equal(response.status, 200);
  assert.ok(["ok", "unavailable"].includes(response.body.database));
  assert.equal(typeof response.body.serverTime, "string");
});

test("every response includes a request ID", async () => {
  const app = createApp();
  const response = await request(app).get("/health");

  assert.ok(response.headers["x-request-id"]);
  assert.ok(response.headers["x-request-id"].length > 0);
});

test("unknown route returns a 404 plain-English message", async () => {
  const app = createApp();
  const response = await request(app).get("/missing");

  assert.equal(response.status, 404);
  assert.equal(response.body.message, "The requested route was not found.");
});

test("rate limit returns 429 after the limit", async () => {
  const app = createApp({ rateLimitRequests: 2, rateLimitWindowMs: 60000 });

  await request(app).get("/health");
  await request(app).get("/health");
  const response = await request(app).get("/health");

  assert.equal(response.status, 429);
  assert.equal(response.body.message, "Too many requests. Please try again later.");
});
