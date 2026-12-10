const { Pool } = require("pg");
const config = require("./config");

const pool = new Pool({
  connectionString: config.databaseUrl,
  connectionTimeoutMillis: 500
});

async function checkDatabase() {
  await pool.query("SELECT 1");
  return true;
}

async function closeDatabase() {
  await pool.end();
}

module.exports = { pool, checkDatabase, closeDatabase };
