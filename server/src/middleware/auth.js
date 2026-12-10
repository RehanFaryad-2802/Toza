const auth = require("../services/auth");
const HttpError = require("../utils/httpError");

function bearerToken(req) {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : null;
}

async function requireAuth(req, res, next) {
  try {
    req.user = await auth.authenticate(bearerToken(req));
    req.token = bearerToken(req);
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { requireAuth, bearerToken };
