function setupSocket(httpServer) {
  const { Server } = require("socket.io");
  const { pool } = require("../db");
  const auth = require("../services/auth");
  const io = new Server(httpServer, {
    cors: { origin: false }
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth && socket.handshake.auth.token
        ? socket.handshake.auth.token
        : socket.handshake.query.token;
      socket.user = await auth.authenticate(String(token || ""));
      next();
    } catch (error) {
      next(error);
    }
  });

  io.on("connection", async (socket) => {
    await pool.query("UPDATE users SET status='online' WHERE id=$1", [socket.user.id]).catch(() => {});
    socket.join(`user:${socket.user.id}`);

    socket.on("conversation.join", async (conversationId) => {
      try {
        const membership = await pool.query(
          "SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
          [conversationId, socket.user.id]
        );
        if (membership.rows[0]) socket.join(`conversation:${conversationId}`);
      } catch {}
    });

    socket.on("conversation.leave", (conversationId) => socket.leave(`conversation:${conversationId}`));

    socket.on("message.send", async (payload = {}, ack) => {
      try {
        const conversationId = String(payload.conversationId || "");
        const body = typeof payload.body === "string" ? payload.body.trim() : "";
        if (!conversationId) throw Object.assign(new Error("Conversation is required."), { statusCode: 400, code: "VALIDATION_ERROR" });
        if (!body || body.length > 8000) throw Object.assign(new Error("Message body must contain 1-8000 characters."), { statusCode: 400, code: "VALIDATION_ERROR" });
        const membership = await pool.query(
          "SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
          [conversationId, socket.user.id]
        );
        if (!membership.rows[0]) throw Object.assign(new Error("You are not a member of this conversation."), { statusCode: 403, code: "FORBIDDEN" });
        const result = await pool.query(
          `INSERT INTO messages (conversation_id,sender_id,body,message_type,media_url,reply_to_id,client_uuid)
           VALUES ($1,$2,$3,'text',NULL,NULL,NULL) RETURNING *`,
          [conversationId, socket.user.id, body]
        );
        await pool.query("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=$1", [conversationId]);
        io.to(`conversation:${conversationId}`).emit("message.created", result.rows[0]);
        if (typeof ack === "function") ack({ ok: true, message: result.rows[0] });
      } catch (error) {
        if (typeof ack === "function") ack({
          ok: false,
          code: error.code || "SEND_FAILED",
          message: error.message
        });
      }
    });

    socket.on("typing", (payload = {}) => {
      if (payload.conversationId) {
        pool.query(
          "SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND user_id=$2",
          [payload.conversationId, socket.user.id]
        ).then((membership) => {
          if (!membership.rows[0]) return;
          socket.to(`conversation:${payload.conversationId}`).emit("typing", {
            conversationId: payload.conversationId,
            userId: socket.user.id,
            isTyping: Boolean(payload.isTyping)
          });
        }).catch(() => {});
      }
    });

    socket.on("disconnect", async () => {
      await pool.query("UPDATE users SET status='offline' WHERE id=$1", [socket.user.id]).catch(() => {});
    });
  });

  return io;
}

module.exports = setupSocket;
