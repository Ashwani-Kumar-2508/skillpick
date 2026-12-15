import { it, expect } from "vitest";
import { fixtures } from "./fixtures/catalog";
import { sha } from "../packages/core/src/router";
import {
  splitExamples,
  encodeIntents,
  IntentModel,
} from "../packages/core/src/intents";

it("reserves three disjoint examples including the historical diagnostic example", () => {
  const prompts = Array.from({ length: 10 }, (_, i) => "request " + i);
  const split = splitExamples(fixtures[0].id, prompts);
  expect(split.train).toHaveLength(7);
  expect(split.train).not.toContain(
    prompts[parseInt(sha("m8-v1/" + fixtures[0].id).slice(0, 8), 16) % 10],
  );
  expect(new Set([...split.train, ...split.reserved])).toHaveLength(10);
  expect(() => splitExamples("id", Array(10).fill("duplicate"))).toThrow();
});
it("compresses and matches learned intents by skill revision, regardless of catalog order", () => {
  const skills = fixtures.slice(0, 2);
  const a = new Float32Array(384),
    b = new Float32Array(384);
  a[0] = 1;
  b[1] = 1;
  const data = encodeIntents(skills, [
    [a, a, b],
    [b, b, b],
  ]);
  const model = new IntentModel(data, [...skills].reverse());
  expect(model.similarity(skills[0].id, a)).toBeCloseTo(2 / Math.sqrt(5), 2);
  expect(model.similarity(skills[1].id, a)).toBe(0);
  expect(
    new IntentModel(data, [{ ...skills[0], description: "unrelated change" }])
      .size,
  ).toBe(0);
  expect(() => new IntentModel(data.subarray(1), skills)).toThrow();
  expect(() => encodeIntents(skills, [[a], []])).toThrow();
});

it("uses learned goals when terminology differs, while respecting eligibility", async () => {
  const skills = fixtures.slice(0, 2).map((s, i) => ({
    ...s,
    name: i ? "forecasting" : "estimation",
    description: "Planning tool",
  }));
  const a = new Float32Array(384),
    b = new Float32Array(384);
  a[0] = 1;
  b[1] = 1;
  const vectors = new Float32Array(768);
  const { AdaptiveIndex } = await import("../packages/core/src/adaptive");
  const { Router } = await import("../packages/core/src/router");
  const index = new AdaptiveIndex(
    skills,
    skills.map((s) => ({ id: s.id, text: s.description })),
    undefined,
    new IntentModel(encodeIntents(skills, [[a], [b]]), skills),
  );
  const router = new Router(
    skills,
    undefined,
    { embed: async () => b, rank: async () => 0.02, close: async () => {} },
    vectors,
    undefined,
    undefined,
    undefined,
    4,
    index,
  );
  const q = "anticipate demand next quarter";
  expect((await router.find(q)).results[0]?.id).toBe(skills[1].id);
  expect((await router.find(q, { blocked: [skills[1].id] })).results).toEqual(
    [],
  );
});
it("recovers capabilities expressed as examples in descriptive sections", async () => {
  const { CapabilityIndex } = await import("../packages/core/src/capabilities");
  const s = {
    ...fixtures[0],
    description:
      "Data analysis. Use when: exploring a time series. Not for: measuring temperature.",
    routing: {
      capabilities: ["Data analysis"],
      concepts: ["forecasting", "seasonality"],
      examples: ["Estimate annual demand"],
    },
  };
  const index = new CapabilityIndex([s, fixtures[1]]);
  expect(
    index.search("seasonality forecasting").hits.get(s.id)?.words,
  ).toHaveLength(2);
  expect(index.search("estimate demand").hits.get(s.id)?.words).toHaveLength(2);
});
it("weights rare phrases learned outside the description without publishing raw prompts", async () => {
  const { encodeVocabulary, Vocabulary } =
    await import("../packages/core/src/vocabulary");
  const data = encodeVocabulary(
    fixtures,
    fixtures.map((_, i) => [
      "plan a budget",
      i === 1 ? "estimate renovation costs" : "estimate annual costs",
    ]),
  );
  const index = new Vocabulary(data, fixtures);
  const hits = index.search("calculate renovation costs");
  expect(hits.get(fixtures[1].id)).toBeGreaterThan(0);
  expect(hits.has(fixtures[0].id)).toBe(false);
  expect(data.toString("utf8")).not.toContain("renovation");
  expect(() => new Vocabulary(data.subarray(0, 14), fixtures)).toThrow();
});
it("abstains when two unrelated specialties share a weak goal and the same generic passage", async () => {
  const { AdaptiveIndex } = await import("../packages/core/src/adaptive");
  const { Vocabulary, encodeVocabulary } =
    await import("../packages/core/src/vocabulary");
  const skills = fixtures.slice(0, 2).map((s, i) => ({
    ...s,
    name: i ? "scheduling" : "estimation",
    description: "Plan a project",
  }));
  const a = new Float32Array(384);
  a[0] = 1;
  const query = new Float32Array(384);
  query[0] = 0.8;
  query[1] = 0.6;
  const vectors = new Float32Array(768);
  vectors[0] = vectors[384] = 0.9;
  const index = new AdaptiveIndex(
    skills,
    skills.map((s) => ({ id: s.id, text: s.description })),
    undefined,
    new IntentModel(encodeIntents(skills, [[a], [a]]), skills),
    new Vocabulary(encodeVocabulary(skills, [[], []]), skills),
  );
  const scores = await index.rerank("plan something", query, vectors, skills, {
    embed: async () => query,
    rank: async () => 0.05,
    close: async () => {},
  });
  expect(scores.size).toBe(0);
});
it("keeps close alternatives for a detailed goal with independent supporting evidence", async () => {
  const { AdaptiveIndex } = await import("../packages/core/src/adaptive");
  const { Vocabulary, encodeVocabulary } =
    await import("../packages/core/src/vocabulary");
  const skills = fixtures.map((s, i) => ({
    ...s,
    description:
      i < 2
        ? "estimate seasonal renovation demand and staffing for the regional store"
        : s.description,
  }));
  const requests = skills.map((s) => [s.description, s.description]);
  const a = new Float32Array(384);
  a[0] = 1;
  const query = new Float32Array(384);
  query[0] = 0.85;
  query[1] = Math.sqrt(1 - 0.85 ** 2);
  const vectors = new Float32Array(384 * skills.length);
  vectors.set(a);
  vectors.set(a, 384);
  const index = new AdaptiveIndex(
    skills,
    skills.map((s) => ({ id: s.id, text: s.description })),
    undefined,
    new IntentModel(
      encodeIntents(
        skills,
        skills.map(() => [a]),
      ),
      skills,
    ),
    new Vocabulary(encodeVocabulary(skills, requests), skills),
  );
  const scores = await index.rerank(
    "estimate seasonal demand for renovation staffing in a regional store",
    query,
    vectors,
    skills,
    { embed: async () => query, rank: async () => 0.05, close: async () => {} },
  );
  expect([...scores.keys()]).toEqual([skills[0].id, skills[1].id]);
});

it("reuses precomputed postings only for the original chunks and ownership", async () => {
  const { packPostings, readPostings } =
    await import("../packages/core/src/postings");
  const skills = [{ ...fixtures[0], chunk_ids: ["0", "1"] }];
  const raw = Buffer.from(
    JSON.stringify([
      { id: skills[0].id, text: "first" },
      { id: skills[0].id, text: "quux quux" },
    ]),
  );
  const data = packPostings(skills, raw);
  const table = readPostings(data, skills, raw)!;
  expect(Array.from(table.get("quux")!.chunks)).toEqual([1]);
  expect(table.get("quux")!.frequency).toBe(1);
  expect(table.get("unknownword")).toBeUndefined();
  const { CapabilityIndex } = await import("../packages/core/src/capabilities");
  const chunks = JSON.parse(raw.toString());
  const original = new CapabilityIndex(skills, chunks);
  const cached = new CapabilityIndex(skills, chunks, table.capabilities);
  expect(cached.search(skills[0].name)).toEqual(
    original.search(skills[0].name),
  );
  expect(cached.profiles).toEqual(original.profiles);
  expect(readPostings(data, skills, Buffer.from("changed"))).toBeUndefined();
  expect(
    readPostings(data, [{ ...skills[0], chunk_ids: ["1", "0"] }], raw),
  ).toBeUndefined();
  expect(readPostings(data.subarray(0, -1), skills, raw)).toBeUndefined();
});
