import { join, resolve } from "node:path";
import { Router, index, sha } from "../packages/core/src/router";
import { atomic, Store } from "../packages/core/src/store";
import { names } from "../packages/core/src/models";
import { fake } from "./fixtures/home";

import { it, expect, vi } from "vitest";
import { AdaptiveIndex, buildPostings } from "../packages/core/src/adaptive";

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
    const { loadIndex } = await import("../packages/core/src/load-index");
    const loaded = await loadIndex(
      resolve("dist"),
      skills,
      join(root, "chunks.json"),
      sha(JSON.stringify(chunks)),
    );
    expect(loaded).toBeInstanceOf(AdaptiveIndex);
    await expect(
      loadIndex(resolve("dist"), skills, join(root, "chunks.json"), "wrong"),
    ).rejects.toThrow(/Corrupt chunk/);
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

it("checks a longer opening for a multi-term leader when short passages miss", async () => {
  const extended = chunks.map((c, i) => ({
    ...c,
    text:
      (i < 10 ? "queue service" : "other") + " ".repeat(400) + "confirmation",
  }));
  const index = new AdaptiveIndex(skills, extended);
  const query = new Float32Array(384);
  query[0] = 1;
  const vectors = new Float32Array(384 * chunks.length);
  for (let i = 0; i < chunks.length; i++) {
    const v = i < 2 ? 0.8 : 0.75;
    vectors[i * 384] = v;
    vectors[i * 384 + 1] = Math.sqrt(1 - v * v);
  }
  const rank = vi.fn(async (_q: string, text: string) =>
    text.includes("confirmation") ? 0.95 : 0.1,
  );
  const result = await index.rerank("queue service", query, vectors, skills, {
    rank,
    embed: async () => query,
    close: async () => {},
  });
  expect(result.get(skills[0].id)).toBeGreaterThan(0.65);
  expect(rank.mock.calls.at(-1)?.[1]).toContain("confirmation");
  const rival = vi.fn(async (_q: string, text: string) =>
    text.includes("confirmation")
      ? 0.95
      : text.includes("guide-0")
        ? 0.1
        : 0.51,
  );
  const disputed = await index.rerank("queue service", query, vectors, skills, {
    rank: rival,
    embed: async () => query,
    close: async () => {},
  });
  expect(disputed.size).toBe(0);
  expect(rival).toHaveBeenCalledTimes(2);
});

it("counts Unicode and programming language tokens once per skill and per chunk", () => {
  const repeated = chunks.map((c) => ({
    ...c,
    text: "C++ C++ C# Café CAFÉ 你好",
  }));
  const postings = buildPostings(skills, repeated);
  for (const token of ["c++", "c#", "café", "你好"]) {
    expect(postings.get(token)?.frequency).toBe(skills.length);
    expect(postings.get(token)?.chunks).toEqual([1, 3, 5, 7, 9, 11]);
  }
});

it("preserves escaped JSON boundaries and rejects invalid chunk references", async () => {
  const f = fake();
  try {
    const { prepareIndex } = await import("../packages/core/src/load-index");
    const path = join(f.dir, "chunks.json");
    const tricky = chunks.map((c) => ({
      ...c,
      text: c.text + ' },{"id":"fake"} café',
    }));
    for (const indent of [0, 2]) {
      atomic(path, JSON.stringify(tricky, null, indent));
      expect(prepareIndex(skills, path).postings.get("café")?.frequency).toBe(
        skills.length,
      );
    }
    expect(
      () =>
        new AdaptiveIndex([{ ...skills[0], chunk_ids: ["-1"] }], [chunks[0]]),
    ).toThrow(/ownership/);
  } finally {
    f.cleanup();
  }
});

it("uses full descriptions to resolve competing high passage scores", async () => {
  const candidates = skills.slice(0, 2).map((s, i) => ({
    ...s,
    description:
      "Shared context ".repeat(30) +
      (i ? "irrelevant details" : "handles recovery"),
  }));
  const data = chunks
    .slice(0, 4)
    .map((c, i) => ({ ...c, text: i % 2 ? "shared failure" : "title" }));
  const query = new Float32Array(384).fill(1);
  const result = await new AdaptiveIndex(candidates, data).rerank(
    "shared failure",
    query,
    new Float32Array(384 * 4).fill(1),
    candidates,
    {
      embed: async () => query,
      rank: async (_, text) =>
        text.includes("handles recovery")
          ? 0.99
          : text.includes("irrelevant details")
            ? 0.1
            : 0.94,
      close: async () => {},
    },
  );
  expect([...result.keys()]).toEqual([candidates[0].id]);
});

it("recovers a distinct metadata leader when passage relevance is weak", async () => {
  const records = skills.map((s, i) => ({
    ...s,
    description:
      i === 0 ? "compare quartz histogram bucket boundaries" : "compare values",
    chunk_ids: [String(i)],
  }));
  const query = new Float32Array(384);
  query[0] = 1;
  const vectors = new Float32Array(384 * records.length);
  for (let i = 0; i < records.length; i++) {
    vectors[i * 384] = 0.18;
    vectors[i * 384 + 1] = 0.96;
  }
  const index = new AdaptiveIndex(
    records,
    records.map((s) => ({ id: s.id, text: s.description })),
  );
  const result = await index.rerank(
    "compare quartz histogram boundaries across deployments",
    query,
    vectors,
    records,
    {
      embed: async () => query,
      rank: async () => 0.01,
      close: async () => {},
    },
  );
  expect([...result.keys()]).toEqual([records[0].id]);
});

it("does not give a retrieval-only pass for generic instruction words", async () => {
  const records = skills.map((s, i) => ({
    ...s,
    description: i === 0 ? "make a" : "other",
    chunk_ids: [String(i)],
  }));
  const query = new Float32Array(384).fill(1);
  const index = new AdaptiveIndex(
    records,
    records.map((s) => ({ id: s.id, text: s.description })),
  );
  const result = await index.rerank(
    "make a sandwich",
    query,
    new Float32Array(384 * records.length).fill(1),
    records,
    {
      embed: async () => query,
      rank: async () => 0,
      close: async () => {},
    },
  );
  expect(result.size).toBe(0);
});

it("can recover a relevant candidate outside the initial four without reranking the whole catalog", async () => {
  const records = Array.from({ length: 16 }, (_, i) => ({
    ...fixtures[i],
    id: "test/repo/adapter-" + String(i).padStart(2, "0"),
    name: "adapter-" + i,
    description:
      "quartz conversion " + (i === 7 ? "preserve ordering" : "guide"),
    chunk_ids: [String(i)],
  }));
  const chunks = records.map((s) => ({ id: s.id, text: s.description }));
  const v = new Float32Array(384).fill(1);
  const rank = vi.fn(async (_q: string, text: string) =>
    text.includes("preserve ordering") ? 0.99 : 0.01,
  );
  const result = await new AdaptiveIndex(records, chunks).rerank(
    "quartz conversion",
    v,
    new Float32Array(384 * records.length).fill(1),
    records,
    { embed: async () => v, rank, close: async () => {} },
  );
  expect(result.has(records[7].id)).toBe(true);
  expect(rank.mock.calls.length).toBeLessThanOrEqual(12);
});
