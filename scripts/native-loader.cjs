// This file runs inside dist/ort. No network or install scripts are needed.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { homedir } = require("node:os");
const { gunzipSync } = require("node:zlib");
const platform = process.platform + "-" + process.arch;
const entries = require("./files.json")[platform];
if (!entries) throw Error("Unsupported native platform");
const digest = (data) => createHash("sha256").update(data).digest("hex");
const parent = path.join(homedir(), ".skillpick", "runtime");
const root = path.join(parent, digest(JSON.stringify(entries)));
const check = (dir) => {
  const actual = fs.readdirSync(dir);
  if (actual.length !== entries.length || fs.lstatSync(dir).isSymbolicLink())
    throw Error("Unexpected native cache contents");
  for (const { file, hash } of entries) {
    const target = path.join(dir, file);
    if (
      !fs.lstatSync(target).isFile() ||
      digest(fs.readFileSync(target)) !== hash
    )
      throw Error("Runtime digest mismatch");
  }
};
if (!fs.existsSync(root)) {
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const temp = fs.mkdtempSync(path.join(parent, "staging-"));
  try {
    for (const { file, hash, bytes } of entries) {
      const data = gunzipSync(
        fs.readFileSync(path.join(__dirname, platform, file + ".gz")),
        { maxOutputLength: bytes },
      );
      if (digest(data) !== hash) throw Error("Corrupt packaged runtime");
      fs.writeFileSync(path.join(temp, file), data, {
        flag: "wx",
        mode: 0o700,
      });
    }
    try {
      fs.renameSync(temp, root);
    } catch (error) {
      if (!fs.existsSync(root)) throw error;
    }
  } finally {
    if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true });
  }
}
check(root);
module.exports = require(path.join(root, "onnxruntime_binding.node"));
