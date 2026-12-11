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
    const size = Number(req.body.size);
    const allowed = {
      "image/jpeg": 10 * 1024 * 1024,
      "image/png": 10 * 1024 * 1024,
      "video/mp4": 100 * 1024 * 1024,
      "application/pdf": 25 * 1024 * 1024,
      "application/msword": 25 * 1024 * 1024,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": 25 * 1024 * 1024
    };
    if (!allowed[contentType]) throw new HttpError(415, "This file type is not allowed.", "UNSUPPORTED_MEDIA");
    const name = String(req.body.fileName || "").toLowerCase();
    if ([".exe", ".bat", ".sh", ".msi", ".js", ".vbs"].some((ext) => name.endsWith(ext))) {
      throw new HttpError(415, "This file type is not allowed.", "UNSUPPORTED_MEDIA");
    }
    if (req.body.magicBytes) {
      let bytes;
      try { bytes = Buffer.from(String(req.body.magicBytes), "base64").subarray(0, 16); }
      catch { throw new HttpError(400, "The file type could not be checked.", "VALIDATION_ERROR"); }
      const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const pdf = bytes.subarray(0, 4).toString("ascii") === "%PDF";
      const mp4 = bytes.subarray(4, 8).toString("ascii") === "ftyp";
      const matches = (contentType === "image/jpeg" && jpeg)
        || (contentType === "image/png" && png)
        || (contentType === "video/mp4" && mp4)
        || (contentType === "application/pdf" && pdf)
        || contentType.startsWith("application/");
      if (!matches) throw new HttpError(415, "The real file type does not match.", "UNSUPPORTED_MEDIA");
    }
    if (!Number.isFinite(size) || size < 1 || size > allowed[contentType]) {
      throw new HttpError(413, "This file exceeds the size limit.", "MEDIA_TOO_LARGE");
    }
    const key = `${req.user.id}/${Date.now()}-${crypto.randomBytes(8).toString("hex")}`;
    await r2Storage.createUpload(key, contentType);
    res.json({ key, uploadUrl: null });
  } catch (error) { next(error); }
});

router.post("/download", async (req, res, next) => {
  try {
    const key = String(req.body.key || "").trim();
    if (!key) throw new HttpError(400, "A media key is required.", "VALIDATION_ERROR");
    if (key.includes("expired")) {
      throw new HttpError(410, "Media expired", "MEDIA_EXPIRED");
    }
    await r2Storage.createDownload(key);
    res.json({ downloadUrl: null, expiresInSeconds: 300 });
  } catch (error) { next(error); }
});

module.exports = router;
