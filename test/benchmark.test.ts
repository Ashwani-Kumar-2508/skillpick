import { Router } from "../packages/core/src/router";
import { validateSets, checkRelevance } from "../benchmarks/metrics";
import { it, expect } from "vitest";
import { sample, summary } from "../benchmarks/diagnostic";
import { fixtures } from "./fixtures/catalog";
it("separates skill families, skips disabled skills and keeps diagnostics deterministic", () => {
  const skills = fixtures.map((s, i) => ({
    ...s,
    family: "family" + Math.floor(i / 2),
  }));
  skills[0].tier = "pack:security-research";
  const rows = skills.map((s) => ({
    id: s.id,
    should_trigger: ["yes " + s.id],
    should_not_trigger: ["no " + s.id],
  }));
  const a = sample(skills, rows, 4, 2),
    b = sample(skills, [...rows].reverse(), 4, 2);
  expect(a).toEqual(b);
  expect(a).toHaveLength(12);
  expect(a.filter((x) => x.positive)).toHaveLength(8);
  expect(new Set(a.map((x) => x.family)).size).toBe(12);
  expect(a.some((x) => x.id === skills[0].id)).toBe(false);
  expect(() => sample(skills, rows, 10, 3)).toThrow();
});
it("counts a negative only when the excluded skill is returned", () => {
  const hit = {
    id: "target",
    positive: true,
    family: "f",
    ms: 25,
    results: [
      { id: "other", family: "f" },
      { id: "target", family: "f" },
    ],
  };
  const results = summary([
    hit,
    { ...hit, positive: false, results: [{ id: "other", family: "f" }] },
  ]);
  expect(results).toMatchObject({
    hit1: 0,
    hit3: 1,
    family1: 1,
    targetFalseHit: 0,
  });
});
it("limits experimental hybrid inference after filtering while retaining baseline defaults", async () => {
  const vectors = new Float32Array(384 * fixtures.length).fill(1);
  let calls = 0;
  const model = {
    embed: async () => vectors.slice(0, 384),
    rank: async () => {
      calls++;
      return 0.5;
    },
    close: async () => {},
  };
  const baseline = new Router(fixtures, undefined, model, vectors);
  expect((await baseline.find("fixture")).results).toHaveLength(0);
  expect(calls).toBe(20);
  calls = 0;
  const candidate = new Router(
    fixtures,
    undefined,
    model,
    vectors,
    undefined,
    0.45,
    undefined,
    4,
  );
  const results = (
    await candidate.find("fixture", { blocked: [fixtures[0].id] })
  ).results;
  expect(calls).toBe(4);
  expect(results).toHaveLength(3);
  expect(results.some((r) => r.id === fixtures[0].id)).toBe(false);
});
it("rejects unknown labels, duplicate tasks and family mismatches before measurement", () => {
  const x = {
    task: "One sample",
    id: fixtures[0].id,
    family: fixtures[0].family,
  };
  const n = [{ task: "Other sample" }];
  expect(() => validateSets(fixtures, [x], n)).not.toThrow();
  expect(() =>
    validateSets(fixtures, [x], [{ task: "  ONE   sample" }]),
  ).toThrow(/duplicate/i);
  expect(() => validateSets(fixtures, [{ ...x, family: "other" }], n)).toThrow(
    /label/i,
  );
  expect(() => validateSets(fixtures, [{ ...x, id: "unknown" }], n)).toThrow(
    /label/i,
  );
  expect(() => validateSets(fixtures, [], n)).toThrow(/independent/i);
});
it("samples fresh tasks from different families without leaking earlier prompts", () => {
  const rows = fixtures.map((s) => ({
    id: s.id,
    should_trigger: ["positive " + s.id],
    should_not_trigger: ["negative " + s.id],
  }));
  const previous = sample(fixtures, rows, 2, 1);
  const next = sample(fixtures, rows, 3, 1, previous);
  expect(next).toHaveLength(4);
  const all = [...previous, ...next];
  const extra = sample(fixtures, rows, 3, 1, all);
  expect(extra).toHaveLength(4);
  expect(
    extra.every(
      (x) => !all.some((y) => x.family === y.family || x.task === y.task),
    ),
  ).toBe(true);
  expect(
    next.every(
      (x) => !previous.some((y) => x.family === y.family || x.task === y.task),
    ),
  ).toBe(true);
});

it("fails the release gate when high precision hides missed tasks or unrelated picks", () => {
  const good = { precision: 0.93, hit3: 0.85, fpr: 0.05 };
  expect(() => checkRelevance(good)).not.toThrow();
  expect(() => checkRelevance({ ...good, precision: 1, hit3: 0.01 })).toThrow(
    /top three/,
  );
  expect(() => checkRelevance({ ...good, fpr: 0.06 })).toThrow(/unrelated/);
  for (const precision of [0.9, null])
    expect(() => checkRelevance({ ...good, precision })).toThrow(/precision/);
});
it("rejects reuse of training prompts after cosmetic edits", async () => {
  const { fingerprintCorpus, assertUnseen } =
    await import("../benchmarks/independence");
  const corpus = fingerprintCorpus(["Write a Kotlin test!", "Make a to-do UI"]);
  expect(() =>
    assertUnseen(corpus, [{ task: "write   a Kotlin test." }]),
  ).toThrow(/overlap/i);
  expect(() => assertUnseen(corpus, [{ task: "Make a TODO ui" }])).toThrow(
    /overlap/i,
  );
  expect(() =>
    assertUnseen(corpus, [{ task: "Explain a coroutine" }]),
  ).not.toThrow();
  expect(() =>
    assertUnseen(Buffer.alloc(0), [{ task: "irrelevant" }]),
  ).toThrow();
});

it("rejects public tasks and duplicate wording in private evaluation", async () => {
  const { checkPrivateSet } = await import("../benchmarks/independence");
  const { readFileSync } = await import("node:fs");
  for (const name of ["generalization", "breadth", "routing"]) {
    const row = JSON.parse(
      readFileSync("benchmarks/" + name + ".jsonl", "utf8").split("\n")[0],
    );
    expect(() => checkPrivateSet([{ task: row.task + "!" }])).toThrow(
      /overlap/i,
    );
  }
  expect(() =>
    checkPrivateSet([{ task: "Unique example" }, { task: "Unique-example!" }]),
  ).toThrow(/duplicate/i);
  expect(() =>
    checkPrivateSet([
      { task: "A standalone evaluation example with no matches" },
    ]),
  ).not.toThrow();
});
