const http = require("http");
const createApp = require("./app");
const config = require("./config");
const setupSocket = require("./realtime/socket");
const { closeDatabase } = require("./db");

const app = createApp();
const httpServer = http.createServer(app);
const io = setupSocket(httpServer);
app.locals.io = io;

httpServer.listen(config.port, () => {
  console.log(JSON.stringify({
    time: new Date().toISOString(),
    level: "info",
    requestId: null,
    route: "server",
    status: 200,
    duration: null
  }));
});

async function shutdown() {
  io.close();
  httpServer.close(async () => {
    await closeDatabase();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

module.exports = { httpServer, io };
