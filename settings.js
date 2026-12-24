const fs = require("node:fs");
const path = require("node:path");

// Local settings and credentials stay outside the public repository.
const local = fs.existsSync(path.join(__dirname, "config.js")) ? require("./config") : {};

module.exports = {
  MAX_FILE_MB: 500,
  COMPRESS_OVER_MB: 50,
  KEEP_ORIGINAL: false,
  GS_PATH: "",
  ...local,
  PORT: process.env.PORT || local.PORT || 3000,
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || local.ADMIN_EMAIL || "",
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || local.ADMIN_PASSWORD || ""
};
