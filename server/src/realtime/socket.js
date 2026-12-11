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
