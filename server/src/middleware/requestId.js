const { randomUUID } = require("crypto");

function requestId(req, res, next) {
  const supplied = req.get("X-Request-ID");
  const id = supplied && supplied.trim() ? supplied.trim().slice(0, 128) : randomUUID();

  req.requestId = id;
  res.setHeader("X-Request-ID", id);
  res.locals.requestId = id;
  res.locals.startedAt = process.hrtime.bigint();
  next();
}

module.exports = requestId;
