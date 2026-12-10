const express = require("express");
const crypto = require("crypto");
const { requireAuth } = require("../middleware/auth");
const { r2Storage } = require("../services/adapters");
const HttpError = require("../utils/httpError");

const router = express.Router();
router.use(requireAuth);

router.post("/presign", async (req, res, next) => {
  try {
    const contentType = String(req.body.contentType || "").slice(0, 100);
    if (!contentType) throw new HttpError(400, "contentType is required.", "VALIDATION_ERROR");
    const key = `${req.user.id}/${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
    await r2Storage.createUpload(key, contentType);
    res.json({ key, uploadUrl: null });
  } catch (error) { next(error); }
});

module.exports = router;
