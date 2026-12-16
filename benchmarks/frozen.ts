// Frozen, independently authored evaluation (benchmarks/frozen/<version>).
// Verifies every file against MANIFEST.json before measuring, so an edited
// label or prompt fails loudly instead of silently changing the result.
//
// Usage: tsx benchmarks/frozen.ts [--version v1] [--no-ranker] [--out file]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? undefined : process.argv[i + 1];
};
const dir = "benchmarks/frozen/" + (arg("--version") ?? "v1") + "/";
const manifest = JSON.parse(readFileSync(dir + "MANIFEST.json", "utf8"));
const read = (name: string) => {
  const body = readFileSync(dir + name, "utf8").replace(/\r\n/g, "\n");
  assert.equal(
    createHash("sha256").update(body).digest("hex"),
    manifest.sha256[name],
    name + " does not match its frozen fingerprint",
  );
  return body.trim().split("\n").map((l) => JSON.parse(l));
};
const positives = read("positives.jsonl") as {
  id: string;
  name: string;
  level: string;
  names_skill: boolean;
  task: string;
}[];
const negatives = read("negatives.jsonl") as { task: string; kind: string }[];
const website = read("website.jsonl") as {
  task: string;
  category: string;
  accept: string[];
  goals?: string[][];
}[];
const store = new Store(resolve("catalog/build"), () => false);
const known = new Set(store.visible().map((s) => s.id));
const { router, model } = await store.router(resolve("dist"));
assert.ok(model, "Hybrid runtime required");
if (process.argv.includes("--no-ranker") && router.adaptive)
  router.adaptive.ranker = undefined;
const pct = (a: number, b: number) => +((100 * a) / Math.max(1, b)).toFixed(2);
const times: number[] = [];
let invalid = 0,
  duplicates = 0;
async function find(task: string) {
  const t = performance.now();
  const { results } = await router.find(task);
  times.push(performance.now() - t);
  if (results.some((r) => !known.has(r.id))) invalid++;
  if (new Set(results.map((r) => r.id)).size !== results.length) duplicates++;
  return results;
}
try {
  const levels: Record<string, { n: number; first: number; three: number }> = {};
  let first = 0,
    three = 0,
    answered = 0,
    byName = 0;
  for (const x of positives) {
    const r = await find(x.task);
    const l = (levels[x.level] ??= { n: 0, first: 0, three: 0 });
    l.n++;
    if (r.length) answered++;
    if (r[0]?.id === x.id) {
      first++;
      l.first++;
    }
    if (r.some((y) => y.id === x.id)) {
      three++;
      l.three++;
    }
    if (r.some((y) => y.name === x.name)) byName++;
  }
  let falsePositive = 0;
  for (const x of negatives) if ((await find(x.task)).length) falsePositive++;
  let wFirst = 0,
    wThree = 0,
    goals = 0,
    covered = 0,
    multi = 0,
    fullyCovered = 0;
  for (const x of website) {
    const r = await find(x.task);
    const ids = r.map((y) => y.id);
    if (x.accept.includes(ids[0])) wFirst++;
    if (ids.some((id) => x.accept.includes(id))) wThree++;
    if (x.goals) {
      multi++;
      const hits = x.goals.filter((g) => ids.some((id) => g.includes(id)));
      goals += x.goals.length;
      covered += hits.length;
      if (hits.length === x.goals.length) fullyCovered++;
    }
  }
  const sorted = times.sort((a, b) => a - b);
  const report = {
    version: manifest.version,
    ranker: !!router.adaptive?.ranker,
    positives: {
      total: positives.length,
      answered,
      hit1: pct(first, positives.length),
      precision: pct(first, answered),
      hit3: pct(three, positives.length),
      hit3ByName: pct(byName, positives.length),
      byLevel: Object.fromEntries(
        Object.entries(levels).map(([k, v]) => [
          k,
          { n: v.n, hit1: pct(v.first, v.n), hit3: pct(v.three, v.n) },
        ]),
      ),
    },
    negatives: { total: negatives.length, fpr: pct(falsePositive, negatives.length) },
    website: {
      total: website.length,
      hit1: pct(wFirst, website.length),
      hit3: pct(wThree, website.length),
      multiIntent: {
        prompts: multi,
        goalCoverage: pct(covered, goals),
        fullCoverage: pct(fullyCovered, multi),
      },
    },
    invalid,
    duplicates,
    p95ms: Math.round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
  };
  console.log(JSON.stringify(report, null, 2));
  const out = arg("--out");
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
} finally {
  await model.close();
}
