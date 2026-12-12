import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { atomic } from "../../core/src/store";
import { sha } from "../../core/src/router";
import { models, names, type Models } from "../../core/src/models";

// Pin the conversion and all files that affect inference, including tokenizers.
export const modelFiles = [
  "config.json",
  "tokenizer_config.json",
  "tokenizer.json",
  "onnx/model_quantized.onnx",
] as const;
const tokenizerHash =
  "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66";
const releases = [
  {
    name: names[0],
    revision: "ea104dacec62c0de699686887e3f920caeb4f3e3",
    hashes: [
      "fa73f90bf92c8cace1fbcb709626306f2bdbc9ea3e5b5f94b440df9b6aa56350",
      "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
      tokenizerHash,
      "6c9c6101a956d62dfb5e7190c538226c0c5bb9cb27b651234b6df063ee7dbfe4",
    ],
  },
  {
    name: names[1],
    revision: "a09144355adeed5f58c8ed011d209bf8ee5a1fec",
    hashes: [
      "d827779a72d27ae68cf878a6fc2e954542663fe21ca515d9f4783fc96be2d37e",
      "0b29c7bfc889e53b36d9dd3e686dd4300f6525110eaa98c76a5dafceb2029f53",
      tokenizerHash,
      "e9d8ebf845c413e981c175bfe49a3bfa9b3dcce2a3ba54875ee5df5a58639fbe",
    ],
  },
];
export const assets = releases.flatMap(({ name, revision, hashes }) =>
  modelFiles.map((file, i) => ({
    path: name + "/" + file,
    hash: hashes[i],
    url: "https://huggingface.co/" + name + "/resolve/" + revision + "/" + file,
  })),
);
export async function ensureFiles(
  cache: string,
  files = assets,
  download = fetch,
) {
  for (const file of files) {
    const target = join(cache, file.path);
    try {
      if (existsSync(target) && sha(readFileSync(target)) === file.hash)
        continue;
      console.error("Downloading " + file.path);
      const response = await download(file.url, {
        signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (sha(bytes) !== file.hash) throw Error("SHA-256 mismatch");
      atomic(target, bytes);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const reason = /^(HTTP \d+|SHA-256 mismatch)$/.test(message)
        ? message
        : (error as NodeJS.ErrnoException)?.code || "download or write failed";
      throw Error(
        "Model " +
          file.path +
          " at " +
          target +
          " (" +
          reason +
          "). Check network access to Hugging Face, proxy settings, free disk space and write permissions. Retry pnpm pipeline models.",
      );
    }
  }
}
export async function prepareModels(
  base: string,
  load = models,
  ensure = ensureFiles,
): Promise<Models> {
  const cache = resolve(base, "models");
  await ensure(cache);
  const model = await load(cache, resolve("dist"));
  if (!model)
    throw Error(
      "Model files verified at " +
        cache +
        " but both ONNX runtimes failed. Run pnpm build and retry pnpm pipeline models.",
    );
  try {
    const embedding = await model.embed("fixture");
    const score = await model.rank("fixture", "fixture");
    if (
      embedding.length !== 384 ||
      !Number.isFinite(Math.hypot(...embedding)) ||
      Math.abs(Math.hypot(...embedding) - 1) > 0.001 ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 1
    )
      throw Error("Invalid inference output");
  } catch {
    await model.close();
    throw Error(
      "Model inference failed in " +
        cache +
        ". Check ONNX runtime availability and memory. Run pnpm build and retry pnpm pipeline models.",
    );
  }
  for (const name of names)
    console.error("Verified model " + join(cache, name));
  return model;
}
