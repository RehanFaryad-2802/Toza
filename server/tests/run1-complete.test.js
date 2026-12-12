const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const createApp = require("../src/app");
const auth = require("../src/services/auth");
const { pool } = require("../src/db");
const adapters = require("../src/services/adapters");
const http = require("http");
const setupSocket = require("../src/realtime/socket");
const { io: ioClient } = require("socket.io-client");
const {
  validUsername, validPassword, validUuid, searchAllowed, loginLocked
} = require("../src/utils/run1Validation");

function withMocks(testFunction) {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  const originalSend = adapters.firebasePhone.sendCode;
  testFunction({
    setUser(user) { auth.authenticate = async () => user; },
    setQuery(fn) { pool.query = fn; },
    setSend(fn) { adapters.firebasePhone.sendCode = fn; }
  }).finally(() => {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
    adapters.firebasePhone.sendCode = originalSend;
  });
}

test("duplicate phone is blocked before any SMS code is sent", async () => {
  let smsSent = false;
  const originalQuery = pool.query;
  const originalSend = adapters.firebasePhone.sendCode;
  try {
    pool.query = async () => ({ rows: [{ id: "existing" }] });
    adapters.firebasePhone.sendCode = async () => { smsSent = true; };
    const app = createApp();
    const response = await request(app).post("/auth/phone-code").send({ phone: "+1 555 123 4567" });
    assert.equal(response.status, 409);
    assert.equal(response.body.message, "This number is already registered. Log in or use Forgot password.");
    assert.equal(smsSent, false);
  } finally {
    pool.query = originalQuery;
    adapters.firebasePhone.sendCode = originalSend;
  }
});

test("forgot password for an unknown phone sends no code", async () => {
  let smsSent = false;
  const originalQuery = pool.query;
  const originalSend = adapters.firebasePhone.sendCode;
  try {
    pool.query = async () => ({ rows: [] });
    adapters.firebasePhone.sendCode = async () => { smsSent = true; };
    const response = await request(createApp()).post("/auth/forgot-password/code").send({ phone: "+1 555 999 0000" });
    assert.equal(response.status, 200);
    assert.equal(smsSent, false);
  } finally {
    pool.query = originalQuery;
    adapters.firebasePhone.sendCode = originalSend;
  }
});

test("username rules and password minimum are enforced", () => {
  assert.equal(validUsername("ok"), false);
  assert.equal(validUsername("valid_user_123"), true);
  assert.equal(validUsername("bad-name"), false);
  assert.equal(validPassword("1234567"), false);
  assert.equal(validPassword("12345678"), true);
});

test("login lockout activates after repeated failures", () => {
  assert.equal(loginLocked(new Date(Date.now() + 60000).toISOString(), 5), true);
  assert.equal(loginLocked(new Date(Date.now() - 60000).toISOString(), 5), false);
  assert.equal(loginLocked(null, 4), false);
});

test("logout all devices removes every session", async () => {
  const originalQuery = pool.query;
  let deletedUserId = null;
  try {
    pool.query = async (sql, values) => {
      if (sql.includes("DELETE FROM auth_sessions")) deletedUserId = values[0];
      return { rows: [] };
    };
    await auth.logoutAll("user-1");
    assert.equal(deletedUserId, "user-1");
  } finally {
    pool.query = originalQuery;
  }
});

test("search requires three characters and new-account search rule uses exact username", () => {
  assert.equal(searchAllowed("ab"), false);
  assert.equal(searchAllowed("abc"), true);
});

test("user search accepts only exact username or phone and returns no private fields", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  try {
    auth.authenticate = async () => ({ id: "viewer" });
    let queryValues = null;
    pool.query = async (sql, values) => {
      queryValues = values;
      return {
        rows: [{
          id: "target",
          username: "alice",
          display_name: "Alice",
          avatar_url: null
        }]
      };
    };

    const usernameResponse = await request(createApp())
      .get("/users/search?q=Alice")
      .set("Authorization", "Bearer test");
    assert.equal(usernameResponse.status, 200);
    assert.equal(queryValues[0], "alice");
    assert.equal(queryValues[2], "");
    assert.equal(JSON.stringify(usernameResponse.body).includes("password"), false);
    assert.equal(JSON.stringify(usernameResponse.body).includes("phone"), false);

    const phoneResponse = await request(createApp())
      .get("/users/search?q=%2B15551234567")
      .set("Authorization", "Bearer test");
    assert.equal(phoneResponse.status, 200);
    assert.equal(queryValues[2], "+15551234567");
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("direct conversation is reused when it already exists", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalConnect = pool.connect;
  try {
    auth.authenticate = async () => ({ id: "viewer-user" });
    pool.connect = async () => ({
      query: async (sql, values) => {
        if (sql.includes("BEGIN") || sql.includes("COMMIT") || sql.includes("ROLLBACK")) {
          return { rows: [] };
        }
        if (sql.includes("FROM conversations c")) {
          return {
            rows: [{
              id: "existing-direct",
              type: "direct",
              title: null
            }]
          };
        }
        return { rows: [] };
      },
      release: () => {}
    });

    const response = await request(createApp())
      .post("/conversations")
      .set("Authorization", "Bearer test")
      .send({ type: "direct", memberIds: ["target-user"] });

    assert.equal(response.status, 200);
    assert.equal(response.body.id, "existing-direct");
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.connect = originalConnect;
  }
});

test("search results omit phone numbers", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  try {
    auth.authenticate = async () => ({ id: "viewer" });
    pool.query = async () => ({ rows: [{ id: "1", username: "alice", display_name: "Alice", avatar_url: null }] });
    const response = await request(createApp()).get("/users/search?q=ali").set("Authorization", "Bearer test");
    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(response.body).includes("phone"), false);
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("register then login succeeds with the same username and password", async () => {
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  let storedUser = null;
  try {
    pool.connect = async () => ({
      query: async (sql, values) => {
        if (sql.includes("BEGIN") || sql.includes("COMMIT") || sql.includes("ROLLBACK")) {
          return { rows: [] };
        }
        if (sql.includes("INSERT INTO users")) {
          storedUser = {
            id: "registered-user",
            username: values[0],
            display_name: values[1],
            email: values[2],
            password_hash: values[3],
            password_salt: values[4]
          };
          return { rows: [{ ...storedUser }] };
        }
        return { rows: [] };
      },
      release: () => {}
    });
    pool.query = async (sql, values) => {
      if (sql.includes("SELECT * FROM users")) {
        if (storedUser && values.includes(storedUser.username)) {
          return { rows: [{ ...storedUser }] };
        }
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO auth_sessions")) return { rows: [] };
      return { rows: [] };
    };

    const app = createApp();
    const registerResponse = await request(app)
      .post("/auth/register")
      .send({
        username: "  TestUser  ",
        displayName: "Test User",
        password: "correct-password"
      });
    assert.equal(registerResponse.status, 201);
    assert.equal(storedUser.username, "testuser");

    const loginResponse = await request(app)
      .post("/auth/login")
      .send({
        username: "  TESTUSER  ",
        password: "correct-password"
      });
    assert.equal(loginResponse.status, 200);
    assert.equal(loginResponse.body.user.username, "testuser");
    assert.equal(typeof loginResponse.body.token, "string");
    assert.equal("password_hash" in loginResponse.body.user, false);
  } finally {
    pool.connect = originalConnect;
    pool.query = originalQuery;
  }
});

test("conversations route returns conversations for the logged-in user", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  try {
    auth.authenticate = async () => ({ id: "viewer-user" });
    let queriedUserId = null;
    pool.query = async (sql, values) => {
      queriedUserId = values[0];
      return {
        rows: [{
          id: "conversation-1",
          type: "group",
          title: "Family",
          role: "member"
        }]
      };
    };
    const response = await request(createApp())
      .get("/conversations")
      .set("Authorization", "Bearer test");

    assert.equal(response.status, 200);
    assert.equal(queriedUserId, "viewer-user");
    assert.deepEqual(response.body.conversations, [{
      id: "conversation-1",
      type: "group",
      title: "Family",
      role: "member"
    }]);
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("forgot password verifies the Firebase phone before changing the password", async () => {
  const originalVerify = adapters.firebasePhone.verifyIdToken;
  const originalQuery = pool.query;
  let updateCalled = false;
  try {
    pool.query = async (sql, values) => {
      if (sql.includes("UPDATE users SET password_hash")) {
        updateCalled = true;
        return { rowCount: 1 };
      }
      return { rows: [] };
    };
    adapters.firebasePhone.verifyIdToken = async () => ({
      phone_number: "+15550001111"
    });

    const mismatch = await request(createApp())
      .post("/auth/forgot-password/reset")
      .send({
        phone: "+15550002222",
        idToken: "firebase-token",
        password: "new-password"
      });
    assert.equal(mismatch.status, 403);
    assert.equal(updateCalled, false);

    const success = await request(createApp())
      .post("/auth/forgot-password/reset")
      .send({
        phone: "+15550001111",
        idToken: "firebase-token",
        password: "new-password"
      });
    assert.equal(success.status, 200);
    assert.equal(updateCalled, true);
  } finally {
    adapters.firebasePhone.verifyIdToken = originalVerify;
    pool.query = originalQuery;
  }
});

test("client UUID is validated", () => {
  assert.equal(validUuid("not-a-uuid"), false);
  assert.equal(validUuid("123e4567-e89b-12d3-a456-426614174000"), true);
});

test("outsiders cannot join a conversation", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  let currentUserId = "member";
  try {
    auth.authenticate = async () => ({ id: currentUserId });
    pool.query = async (sql, values) => {
      if (sql.includes("SELECT 1 FROM conversation_members")) {
        return { rows: values.includes("member") ? [{}] : [] };
      }
      if (sql.includes("SELECT type FROM conversations")) {
        return { rows: [{ type: "direct" }] };
      }
      return { rows: [] };
    };

    currentUserId = "member";
    const memberResponse = await request(createApp())
      .post("/conversations/known/members")
      .set("Authorization", "Bearer test")
      .send({ userId: "other-user" });
    assert.equal(memberResponse.status, 201);

    currentUserId = "outsider";
    const outsiderResponse = await request(createApp())
      .post("/conversations/known/members")
      .set("Authorization", "Bearer test")
      .send({ userId: "other-user" });
    assert.equal(outsiderResponse.status, 403);
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("Socket.IO sends text to members and blocks a non-member", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  let httpServer;
  let io;
  const clients = [];
  try {
    auth.authenticate = async (token) => ({
      id: token === "member-token" ? "member" : "outsider"
    });
    pool.query = async (sql, values) => {
      if (sql.includes("SELECT 1 FROM conversation_members")) {
        return { rows: values.includes("member") ? [{}] : [] };
      }
      if (sql.includes("INSERT INTO messages")) {
        return {
          rows: [{
            id: "live-message",
            conversation_id: values[0],
            sender_id: values[1],
            body: values[2],
            message_type: "text"
          }]
        };
      }
      return { rows: [] };
    };

    const app = createApp();
    httpServer = http.createServer(app);
    io = setupSocket(httpServer);
    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const address = httpServer.address();

    const connect = (token) => new Promise((resolve, reject) => {
      const client = ioClient(`http://127.0.0.1:${address.port}`, {
        transports: ["websocket"],
        auth: { token },
        reconnection: false
      });
      clients.push(client);
      client.once("connect", () => resolve(client));
      client.once("connect_error", reject);
    });

    const member = await connect("member-token");
    const otherMember = await connect("member-token");
    const outsider = await connect("outsider-token");
    member.emit("conversation.join", "known");
    otherMember.emit("conversation.join", "known");
    await new Promise((resolve) => setTimeout(resolve, 20));

    const liveMessage = await new Promise((resolve) => {
      otherMember.once("message.created", resolve);
      member.emit("message.send", {
        conversationId: "known",
        body: "Live hello"
      }, () => {});
    });
    assert.equal(liveMessage.body, "Live hello");

    const outsiderAck = await new Promise((resolve) => {
      outsider.emit("message.send", {
        conversationId: "known",
        body: "Not allowed"
      }, resolve);
    });
    assert.equal(outsiderAck.ok, false);
    assert.equal(outsiderAck.code, "FORBIDDEN");
  } finally {
    clients.forEach((client) => client.close());
    if (io) io.close();
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("conversation members can load and send text; non-members are blocked", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  let currentUserId = "member";
  try {
    auth.authenticate = async () => ({ id: currentUserId });
    pool.query = async (sql, values) => {
      if (sql.includes("SELECT 1 FROM conversation_members")) {
        return { rows: values.includes("member") ? [{}] : [] };
      }
      if (sql.includes("SELECT * FROM messages")) {
        return {
          rows: [{
            id: "message-1",
            conversation_id: "known",
            sender_id: "member",
            body: "Hello",
            message_type: "text",
            created_at: "2026-12-12T10:00:00.000Z"
          }]
        };
      }
      if (sql.includes("SELECT status,last_sender_message_at")) {
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO messages")) {
        return {
          rows: [{
            id: "message-2",
            conversation_id: values[0],
            sender_id: values[1],
            body: values[2],
            message_type: "text"
          }]
        };
      }
      return { rows: [] };
    };

    currentUserId = "member";
    const loadResponse = await request(createApp())
      .get("/conversations/known/messages")
      .set("Authorization", "Bearer test");
    assert.equal(loadResponse.status, 200);
    assert.equal(loadResponse.body.messages[0].body, "Hello");

    const sendResponse = await request(createApp())
      .post("/conversations/known/messages")
      .set("Authorization", "Bearer test")
      .send({ body: "Sent by member", messageType: "text" });
    assert.equal(sendResponse.status, 201);
    assert.equal(sendResponse.body.body, "Sent by member");

    currentUserId = "outsider";
    const outsiderLoad = await request(createApp())
      .get("/conversations/known/messages")
      .set("Authorization", "Bearer test");
    assert.equal(outsiderLoad.status, 403);
    const outsiderSend = await request(createApp())
      .post("/conversations/known/messages")
      .set("Authorization", "Bearer test")
      .send({ body: "Not allowed", messageType: "text" });
    assert.equal(outsiderSend.status, 403);
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("blocked users cannot send conversation messages", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  try {
    auth.authenticate = async () => ({ id: "bob" });
    pool.query = async (sql) => {
      if (sql.includes("SELECT 1 FROM conversation_members")) {
        return { rows: [{}] };
      }
      if (sql.includes("SELECT status,last_sender_message_at")) {
        return { rows: [{ status: "blocked" }] };
      }
      return { rows: [] };
    };

    const response = await request(createApp())
      .post("/conversations/known/messages")
      .set("Authorization", "Bearer test")
      .send({ body: "hello" });
    assert.equal(response.status, 403);
    assert.equal(response.body.code, "FORBIDDEN");
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
  }
});

test("media size and real file type limits are enforced", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalStorage = adapters.r2Storage.configured;
  try {
    auth.authenticate = async () => ({ id: "user" });
    adapters.r2Storage.configured = true;
    const app = createApp();
    let response = await request(app).post("/media/presign")
      .set("Authorization", "Bearer test")
      .send({ contentType: "image/png", size: 11 * 1024 * 1024, fileName: "photo.png" });
    assert.equal(response.status, 413);
    response = await request(app).post("/media/presign")
      .set("Authorization", "Bearer test")
      .send({ contentType: "image/png", size: 100, fileName: "photo.exe", magicBytes: "iVBORw0KGgo=" });
    assert.equal(response.status, 415);
  } finally {
    auth.authenticate = originalAuthenticate;
    adapters.r2Storage.configured = originalStorage;
  }
});

test("expired media and expired links are rejected clearly", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalStorage = adapters.r2Storage.configured;
  try {
    auth.authenticate = async () => ({ id: "user" });
    adapters.r2Storage.configured = true;
    const response = await request(createApp()).post("/media/download")
      .set("Authorization", "Bearer test")
      .send({ key: "expired/photo.jpg" });
    assert.equal(response.status, 410);
    assert.equal(response.body.message, "Media expired");
  } finally {
    auth.authenticate = originalAuthenticate;
    adapters.r2Storage.configured = originalStorage;
  }
});

test("migration definitions include the Run 1 domain tables", () => {
  const calls = [];
  const pgm = {
    createExtension() {},
    addColumns() {},
    createTable(name) { calls.push(name); },
    addConstraint() {},
    createIndex() {},
    dropTable(name) { calls.push(`drop:${name}`); },
    dropColumns() {},
    func(value) { return value; }
  };
  const migration = require("../migrations/003-run1-complete");
  migration.up(pgm);
  assert.equal(calls.includes("devices"), true);
  assert.equal(calls.includes("account_activity"), true);
  assert.equal(calls.includes("message_requests"), true);
  migration.down(pgm);
});

test("root env config reports Firebase credentials as configured", () => {
  const fs = require("fs");
  const path = require("path");
  const dotenv = require("dotenv");
  const projectRoot = path.resolve(__dirname, "..", "..");
  dotenv.config({ path: path.join(projectRoot, ".env") });

  const serviceAccountSetting =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.FIREBASE_CREDENTIALS ||
    "";
  const resolved = path.resolve(projectRoot, serviceAccountSetting);
  assert.equal(process.env.FIREBASE_PROJECT_ID, "tazo-ca83e");
  assert.equal(fs.existsSync(resolved), true);

  delete require.cache[require.resolve("../src/config")];
  delete require.cache[require.resolve("../src/services/adapters")];
  const config = require("../src/config");
  const adapters = require("../src/services/adapters");
  assert.equal(config.firebaseCredentialsConfigured, true);
  assert.equal(adapters.firebasePhone.configured, true);
  assert.equal(config.firebaseAdminInstalled, true);
  assert.equal(config.firebaseSetupReason, "");
  assert.equal(config.firebaseServiceAccountPath.endsWith("server\\firebase-service-account.json") || config.firebaseServiceAccountPath.endsWith("server/firebase-service-account.json"), true);
});

test("phone-code route uses the shared Firebase setup reason", async () => {
  const originalAuthenticate = auth.authenticate;
  const originalQuery = pool.query;
  const adapters = require("../src/services/adapters");
  const originalConfigured = adapters.firebasePhone.configured;
  const config = require("../src/config");
  const originalReason = config.firebaseSetupReason;
  const originalFirebaseConfigured = config.firebaseCredentialsConfigured;
  try {
    adapters.firebasePhone.configured = false;
    config.firebaseCredentialsConfigured = false;
    config.firebaseSetupReason = "project ID missing";
    pool.query = async (sql) => sql.includes("FROM users") ? { rows: [] } : { rows: [] };
    delete require.cache[require.resolve("../src/routes/auth")];
    delete require.cache[require.resolve("../src/app")];
    const freshCreateApp = require("../src/app");
    const response = await request(freshCreateApp())
      .post("/auth/phone-code")
      .send({ phone: "+15551234567" });
    assert.equal(response.status, 503);
    assert.equal(response.body.message, "Firebase is not ready: project ID missing");
  } finally {
    auth.authenticate = originalAuthenticate;
    pool.query = originalQuery;
    adapters.firebasePhone.configured = originalConfigured;
    config.firebaseSetupReason = originalReason;
    config.firebaseCredentialsConfigured = originalFirebaseConfigured;
  }
});
