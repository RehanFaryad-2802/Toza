const config = require("../config");

function log(level, fields) {
  const entry = {
    time: new Date().toISOString(),
    level,
    requestId: fields.requestId || null,
    route: fields.route || null,
    status: fields.status || null,
    duration: fields.duration || null,
    ...(fields.errorCode ? { errorCode: fields.errorCode } : {})
  };

  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

module.exports = {
  info(fields) {
    log("info", fields);
  },
  error(fields) {
    log("error", fields);
  }
};
