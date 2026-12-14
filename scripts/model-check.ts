import { homedir } from "node:os";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { models } from "../packages/core/src/models";
globalThis.fetch = async () => {
  throw Error("Unexpected network request");
};
for (const mode of ["cpu", "wasm"] as const) {
  const m = await models(
    process.argv.includes("--catalog")
      ? resolve("catalog/build/models")
      : resolve(homedir(), ".skillpick-pipeline/model-check"),
    resolve("dist"),
    [mode],
  );
  assert.ok(m, "Model initialization failed");
  try {
    const v = await m.embed("fixture");
    assert.equal(v.length, 384);
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 0.001);
    const score = await m.rank("fixture", "fixture");
    assert.ok(Number.isFinite(score) && score >= 0 && score <= 1);
    console.log(mode, "offline embedding and scoring passed");
  } finally {
    await m.close();
  }
}
