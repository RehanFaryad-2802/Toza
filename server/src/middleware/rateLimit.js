function createRateLimit(options) {
  const limit = options.limit;
  const windowMs = options.windowMs;
  const requests = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || "unknown";
    let entry = requests.get(key);

    if (!entry || now - entry.startedAt >= windowMs) {
      entry = { startedAt: now, count: 0 };
      requests.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > limit) {
      res.setHeader("Retry-After", Math.ceil((windowMs - (now - entry.startedAt)) / 1000));
      return res.status(429).json({ message: "Too many requests. Please try again later." });
    }

    return next();
  };
}

module.exports = createRateLimit;
