const dotenv = require("dotenv");

dotenv.config();

function positiveInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}

module.exports = {
  port: positiveInteger(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/tazo",
  rateLimitRequests: positiveInteger(process.env.RATE_LIMIT_REQUESTS, 100),
  rateLimitWindowMs: positiveInteger(process.env.RATE_LIMIT_WINDOW_MS, 60000),
  logLevel: process.env.LOG_LEVEL || "info"
};
