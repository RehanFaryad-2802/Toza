function setupSocket(httpServer) {
  const { Server } = require("socket.io");
  const io = new Server(httpServer, {
    cors: { origin: false }
  });

  io.on("connection", (socket) => {
    socket.disconnect(true);
  });

  return io;
}

module.exports = setupSocket;
