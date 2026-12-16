import "./pack-runtime.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
// Text-only distribution of Transformers.js 3.8.1 (Apache-2.0).
const src = readFileSync(
  "node_modules/@huggingface/transformers/dist/transformers.node.mjs",
  "utf8",
);
mkdirSync("dist", { recursive: true });
for (const file of ["intents.bin", "vocabulary.bin", "postings.bin"])
  writeFileSync("dist/" + file, readFileSync("packages/core/" + file));
// Learned ranker weights (scripts/train-ranker.ts). Optional: without them
// the router keeps the hand-tuned reranker.
for (const file of ["ranker.json"])
  if (existsSync("packages/core/" + file))
    writeFileSync("dist/" + file, readFileSync("packages/core/" + file));
writeFileSync(
  "dist/TRANSFORMERS-LICENSE",
  readFileSync("node_modules/@huggingface/transformers/LICENSE"),
);
for (const mode of ["cpu", "wasm"]) {
  let code = src.replace(
    /^import \* as (\w+) from "sharp";/m,
    'const $1={default:()=>{throw Error("Image processing unavailable")}};',
  );
  if (mode === "wasm")
    code = code.replace(
      /^import \* as (\w+) from "onnxruntime-node";/m,
      `import * as ort from "./ort.node.min.mjs";
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL("./",import.meta.url).href;
const $1={...ort,InferenceSession:{create:(model,opts)=>ort.InferenceSession.create(model,{...opts,executionProviders:["wasm"]})}};`,
    );
  if (mode === "cpu")
    code = code.replace(
      /^import \* as (\w+) from "onnxruntime-node";/m,
      'import ortNative from "./ort/index.js"; const $1={...ortNative,default:ortNative}; export {ortNative};',
    );
  writeFileSync("dist/" + mode + ".mjs", code);
}

import { readdirSync } from "node:fs";
const bundled = new Set();
for (const file of readdirSync("dist").filter((x) => x.endsWith(".js"))) {
  const source = readFileSync("dist/" + file, "utf8");
  for (const match of source.matchAll(
    /^\/\/ (node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(?:@[^/]+\/)?[^/\s]+)\//gm,
  ))
    bundled.add(match[1]);
}
const notices = [];
for (const dir of bundled) {
  const pkg = JSON.parse(readFileSync(dir + "/package.json", "utf8"));
  const license = readdirSync(dir).find((f) => /^licen[sc]e(\.\w+)?$/i.test(f));
  const title = pkg.name + " " + pkg.version + " " + pkg.license;
  if (!license) console.error("No bundled license text for " + title);
  notices.push(
    title + "\n" + (license ? readFileSync(dir + "/" + license, "utf8") : ""),
  );
}
writeFileSync("dist/THIRD-PARTY-NOTICES", notices.join("\n\n"));

// Local packages of the already-released preview use its signed catalog.
// These are the catalog revision and verification pins distributed in
// @piyush01singh/skillpick@1.0.0-preview.1, never values from a download.
if (
  JSON.parse(readFileSync("package.json", "utf8")).version === "1.0.0-preview.1"
) {
  writeFileSync("dist/revision", "c21b32e0bfbd3b2808a25bc05fca810cc178690a");
  writeFileSync(
    "dist/verified-preview.json",
    JSON.stringify({
      "manifest.json":
        "e0f740d97828f0e49c2020ccd4a2924ff9f460f5cef2ae8693791a8b921efa33",
      "manifest.sig":
        "bb6d59742888e729ad8ee83be10e513fd2b8e0e901585c6f349b6a8e413f61ba",
    }),
  );
}
