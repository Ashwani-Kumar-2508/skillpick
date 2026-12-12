import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
// Text-only distribution of Transformers.js 3.8.1 (Apache-2.0).
const src = readFileSync(
  "node_modules/@huggingface/transformers/dist/transformers.node.mjs",
  "utf8",
);
mkdirSync("dist", { recursive: true });
for (const mode of ["cpu", "wasm"]) {
  let code = src.replace(
    /^import \* as (\w+) from "sharp";/m,
    'const $1={default:()=>{throw Error("Image processing unavailable")}};',
  );
  if (mode === "wasm")
    code = code.replace(
      /^import \* as (\w+) from "onnxruntime-node";/m,
      `import * as ort from "onnxruntime-web";
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL("./",import.meta.resolve("onnxruntime-web")).href;
const $1={...ort,InferenceSession:{create:(model,opts)=>ort.InferenceSession.create(model,{...opts,executionProviders:["wasm"]})}};`,
    );
  writeFileSync("dist/" + mode + ".mjs", code);
}
