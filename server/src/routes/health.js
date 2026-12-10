const express = require("express");
const { checkDatabase } = require("../db");

const router = express.Router();

router.get("/", async (req, res, next) => {
  try {
    await checkDatabase();
    res.status(200).json({
      status: "ok",
      database: "ok",
      serverTime: new Date().toISOString()
    });
  } catch {
    res.status(200).json({
      status: "degraded",
      database: "unavailable",
      serverTime: new Date().toISOString()
    });
  }
});

module.exports = router;
