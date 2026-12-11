const logger = require("../utils/logger");

function errorHandler(error, req, res, next) {
  const duration = res.locals.startedAt
    ? Number(process.hrtime.bigint() - res.locals.startedAt) / 1e6
    : null;

  logger.error({
    requestId: res.locals.requestId,
    route: req.originalUrl,
    status: error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
    duration: Math.round(duration * 100) / 100,
    errorCode: error.firebaseErrorCode || null
  });

  const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500;
  const message = status === 500
    ? "The server could not complete the request."
    : error.message;
  res.status(status).json({
    message,
    ...(error.code ? { code: error.code } : {})
  });
}

module.exports = errorHandler;
