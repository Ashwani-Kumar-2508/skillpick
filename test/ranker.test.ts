import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  candidateFeatures,
  featurize,
  parseRanker,
  queryFeatures,
  rankCandidates,
  type CandidateSignals,
} from "../packages/core/src/ranker";

const shipped = readFileSync("packages/core/ranker.json", "utf8");
const signal = (o: Partial<CandidateSignals>): CandidateSignals => ({
  score: 0.8,
  header: 0.6,
  dense: 0.6,
  first: 0.1,
  best: 0.1,
  intent: 0.6,
  support: 2,
  capability: 0,
  capWords: 0,
  name: 0,
  exact: 0,
  linked: false,
  ...o,
});

test("shipped ranker weights validate and use only known features", () => {
  const w = parseRanker(shipped);
  expect(w).toBeDefined();
  expect(w!.stage1.features).toEqual([...candidateFeatures]);
  expect(w!.stage1.query).toEqual([...queryFeatures]);
  expect(w!.answer).toBeGreaterThan(0);
  expect(w!.alternative).toBeLessThanOrEqual(w!.answer);
});

test("corrupt or incompatible ranker files are rejected, never trusted", () => {
  const w = JSON.parse(shipped);
  expect(parseRanker("not json")).toBeUndefined();
  expect(parseRanker("{}")).toBeUndefined();
  expect(parseRanker(JSON.stringify({ ...w, version: 1 }))).toBeUndefined();
  expect(parseRanker(JSON.stringify({ ...w, answer: 2 }))).toBeUndefined();
  expect(parseRanker(JSON.stringify({ ...w, suppress: 0 }))).toBeUndefined();
  const badFeature = structuredClone(w);
  badFeature.stage1.features[0] = "prompt_text";
  expect(parseRanker(JSON.stringify(badFeature))).toBeUndefined();
  const nan = structuredClone(w);
  nan.stage1.w1[0][0] = null;
  expect(parseRanker(JSON.stringify(nan))).toBeUndefined();
  const shape = structuredClone(w);
  shape.stage1.w1.pop();
  expect(parseRanker(JSON.stringify(shape))).toBeUndefined();
});

test("ranking is deterministic, normalized and prefers stronger evidence", () => {
  const w = parseRanker(shipped)!;
  const list = [
    signal({ intent: 0.55, dense: 0.55, score: 0.7 }),
    signal({ intent: 0.86, dense: 0.74, score: 1.3, support: 14, best: 0.4 }),
    signal({ intent: 0.6, dense: 0.58, score: 0.8 }),
  ];
  const a = rankCandidates(w, list, 6),
    b = rankCandidates(w, list, 6);
  expect(a).toEqual(b);
  expect(a[0][1]).toBe(1);
  const total = a.reduce((s, [p]) => s + p, 0);
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThanOrEqual(1 + 1e-9);
});

test("featurize emits every declared feature as a finite number", () => {
  const { rows, query } = featurize([signal({}), signal({ support: 0 })], 0);
  for (const r of rows)
    for (const f of candidateFeatures) expect(Number.isFinite(r[f])).toBe(true);
  for (const f of queryFeatures) expect(Number.isFinite(query[f])).toBe(true);
});
