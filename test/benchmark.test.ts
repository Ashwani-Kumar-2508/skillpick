import { Router } from "../packages/core/src/router";
import { validateSets } from "../benchmarks/metrics";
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
