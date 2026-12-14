import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
} from "node:fs";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
const source = "node_modules/onnxruntime-node";
const out = "dist/ort";
mkdirSync(out, { recursive: true });
writeFileSync(out + "/package.json", JSON.stringify({ type: "commonjs" }));
copyFileSync("scripts/native-loader.cjs", out + "/loader.cjs");
for (const name of ["binding", "backend", "index", "version"]) {
  let code = readFileSync(source + "/dist/" + name + ".js", "utf8");
  if (name === "binding") {
    const replaced = code.replace(
      /require\(.*onnxruntime_binding\.node.\)/,
      'require("./loader.cjs")',
    );
    if (replaced === code) throw Error("Unknown ONNX binding layout");
    code = replaced;
  }
  writeFileSync(out + "/" + name + ".js", code);
}
const files = {};
for (const os of ["linux", "win32", "darwin"])
  for (const arch of ["x64", "arm64"]) {
    const dir = source + "/bin/napi-v3/" + os + "/" + arch;
    const target = os + "-" + arch;
    mkdirSync(out + "/" + target, { recursive: true });
    files[target] = [];
    for (const file of readdirSync(dir).sort()) {
      // Linux packages also contain a second copy with the full version suffix.
      if (
        !/^(onnxruntime_binding\.node|libonnxruntime\.so\.1|libonnxruntime_providers_shared\.so|libonnxruntime\.1\.21\.0\.dylib|onnxruntime\.dll|DirectML\.dll)$/.test(
          file,
        )
      )
        continue;
      const data = readFileSync(dir + "/" + file);
      files[target].push({
        file,
        bytes: data.length,
        hash: createHash("sha256").update(data).digest("hex"),
      });
      writeFileSync(
        out + "/" + target + "/" + file + ".gz",
        gzipSync(data, { level: 3 }),
      );
    }
    if (files[target].length < 2)
      throw Error("Missing native files for " + target);
  }
writeFileSync(out + "/files.json", JSON.stringify(files));
for (const file of [
  "ort.node.min.mjs",
  "ort-wasm-simd-threaded.mjs",
  "ort-wasm-simd-threaded.wasm",
])
  copyFileSync("node_modules/onnxruntime-web/dist/" + file, "dist/" + file);

for (const file of readdirSync("scripts/runtime-notices"))
  copyFileSync("scripts/runtime-notices/" + file, out + "/" + file);
