import { join } from "node:path";
import { Router, index, sha } from "../packages/core/src/router";
import { atomic, Store } from "../packages/core/src/store";
import { names } from "../packages/core/src/models";
import { fake } from "./fixtures/home";

import { it, expect, vi } from "vitest";
import { AdaptiveIndex } from "../packages/core/src/adaptive";

import { fixtures } from "./fixtures/catalog";
const skills = fixtures.slice(0, 6).map((s, i) => ({
  ...s,
  name: "guide-" + i,
  description: "generic tool",
  chunk_ids: [String(2 * i), String(2 * i + 1)],
}));
const chunks = skills.flatMap((s, i) => [
  { id: s.id, text: s.description },
  {
    id: s.id,
    text:
      "troubleshoot service " + (i === 5 ? "zircon shard failover" : "queue"),
  },
]);
function setup() {
  const v = new Float32Array(384);
  v[0] = 1;
  const vectors = new Float32Array(384 * chunks.length);
  for (let i = 0; i < chunks.length; i++) vectors[i * 384] = 1;
  const rank = vi.fn(async (_q: string, _text: string) => 0.95);
  const model = { embed: async () => v, rank, close: async () => {} };
  const router = new Router(
    skills,
    undefined,
    model,
    vectors,
    undefined,
    undefined,
    undefined,
    20,
    new AdaptiveIndex(skills, chunks),
  );
  return { router, rank };
}
it("recovers a distinctive body match, checks one short passage and caches it", async () => {
  const { router, rank } = setup();
  const q = "troubleshoot zircon shard failover";
  expect((await router.find(q)).results[0]?.id).toBe(skills[5].id);
  expect(rank).toHaveBeenCalledTimes(1);
  expect(rank.mock.calls[0][1]).toContain("zircon");
  expect((await router.find(q)).engine).toBe("cache");
});
it("widens ambiguous searches only among eligible candidates, respecting forced and blocked choices", async () => {
  const { router, rank } = setup();
  const blocked = [skills[0].id];
  const result = await router.find("troubleshoot service queue", { blocked });
  expect(rank.mock.calls.length).toBeGreaterThan(1);
  expect(rank.mock.calls.length).toBeLessThanOrEqual(4);
  expect(result.results.some((x) => blocked.includes(x.id))).toBe(false);
  expect(
    (await router.find("tool", { blocked, force: blocked[0] })).results,
  ).toEqual([]);
  expect(
    (await router.find("tool", { force: skills[4].id })).results[0].id,
  ).toBe(skills[4].id);
});
it("rejects misaligned chunk metadata", () => {
  expect(() => new AdaptiveIndex(skills, chunks.slice(1))).toThrow(/chunk/i);
});
it("does not promote a lone accidental word match without semantic support", async () => {
  const { router, rank } = setup();
  rank.mockResolvedValue(0);
  expect((await router.find("unrelated blorp zircon quux")).results).toEqual(
    [],
  );
});

it("loads adaptive search on request and rejects modified signed chunk text", async () => {
  const f = fake();
  try {
    vi.stubEnv("SKILLPICK_ADAPTIVE", "1");
    const files = new Map<string, string | Buffer>([
      [
        "catalog.json",
        JSON.stringify({ schema: 1, skills, core: [], tools: [] }),
      ],
      [
        "vectors.f32",
        Buffer.from(new Float32Array(chunks.length * 384).fill(1).buffer),
      ],
      ["bm25.json", JSON.stringify(index(skills))],
      ["chunks.json", JSON.stringify(chunks)],
    ]);
    const manifest = JSON.stringify({
      files: [...files].map(([path, b]) => ({ path, sha256: sha(b) })),
    });
    const root = join(f.dir, sha(manifest));
    atomic(join(root, "manifest.json"), manifest);
    for (const [path, data] of files) atomic(join(root, path), data);
    for (const name of names)
      atomic(join(root, "models", name, "onnx/model_quantized.onnx"), "");
    atomic(
      join(f.dir, "cpu.mjs"),
      `export const env={};const wrap=f=>Object.assign(f,{dispose(){}});
 export const pipeline=async()=>wrap(()=>({data:new Float32Array(384).fill(1)}));
 export const AutoTokenizer={from_pretrained:()=>()=>({})};
 export const AutoModelForSequenceClassification={from_pretrained:()=>wrap(()=>({logits:{data:[2]}}))}`,
    );
    const store = new Store(root, () => false);
    const { router, model } = await store.router(f.dir);
    try {
      expect((await router.find("zircon shard failover")).results[0]?.id).toBe(
        skills[5].id,
      );
    } finally {
      await model?.close();
    }
    atomic(join(root, "chunks.json"), "[]");
    await expect(store.router(f.dir)).rejects.toThrow(/Corrupt chunk/);
  } finally {
    vi.unstubAllEnvs();
    f.cleanup();
  }
});
it("abstains when near-identical candidates tie without a preference", async () => {
  const { router } = setup();
  expect((await router.find("troubleshoot service queue")).results).toEqual([]);
});
