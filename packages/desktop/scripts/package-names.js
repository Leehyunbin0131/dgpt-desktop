// File names inside the packaged app. They must match electron-builder.yml.
// macOS and Windows file names cannot contain the ":" of "D:GPT Studio".
const DISPLAY_FILE_NAME = "DGPT Studio";
const COMMAND_NAME = "dgpt-studio";

exports.COMMAND_NAME = COMMAND_NAME;
exports.DISPLAY_FILE_NAME = DISPLAY_FILE_NAME;
exports.executableName = function executableName(platform) {
  return platform === "linux" ? COMMAND_NAME : DISPLAY_FILE_NAME;
};
