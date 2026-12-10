const express = require("express");
const config = require("./config");
const requestId = require("./middleware/requestId");
const createRateLimit = require("./middleware/rateLimit");
const errorHandler = require("./middleware/errorHandler");
const healthRoute = require("./routes/health");
const authRoute = require("./routes/auth");
const usersRoute = require("./routes/users");
const conversationsRoute = require("./routes/conversations");
const messagesRoute = require("./routes/messages");
const notificationsRoute = require("./routes/notifications");
const mediaRoute = require("./routes/media");
const backupRoute = require("./routes/backup");
const socialRoute = require("./routes/social");
const logger = require("./utils/logger");

function createApp(options = {}) {
  const app = express();
  app.disable("x-powered-by");
  const rateLimit = createRateLimit({
    limit: options.rateLimitRequests || config.rateLimitRequests,
    windowMs: options.rateLimitWindowMs || config.rateLimitWindowMs
  });

  app.use(express.json({ limit: "16kb" }));
  app.use(requestId);
  app.use(rateLimit);

  app.use((req, res, next) => {
    res.on("finish", () => {
      const duration = res.locals.startedAt
        ? Number(process.hrtime.bigint() - res.locals.startedAt) / 1e6
        : null;

      logger.info({
        requestId: res.locals.requestId,
        route: req.originalUrl,
        status: res.statusCode,
        duration: Math.round(duration * 100) / 100
      });
    });
    next();
  });

  app.use("/health", healthRoute);
  app.use("/auth", authRoute);
  app.use("/users", usersRoute);
  app.use("/conversations", conversationsRoute);
  app.use("/", messagesRoute);
  app.use("/notifications", notificationsRoute);
  app.use("/media", mediaRoute);
  app.use("/backup", backupRoute);
  app.use("/", socialRoute);

  app.use((req, res) => {
    res.status(404).json({ message: "The requested route was not found." });
  });

  app.use(errorHandler);
  return app;
}

module.exports = createApp;
