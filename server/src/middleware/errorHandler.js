const logger = require("../utils/logger");

function errorHandler(error, req, res, next) {
  const duration = res.locals.startedAt
    ? Number(process.hrtime.bigint() - res.locals.startedAt) / 1e6
    : null;

  logger.error({
    requestId: res.locals.requestId,
    route: req.originalUrl,
    status: 500,
    duration: Math.round(duration * 100) / 100
  });

  res.status(500).json({ message: "The server could not complete the request." });
}

module.exports = errorHandler;
