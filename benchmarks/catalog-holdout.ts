import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { splitExamples } from "../packages/core/src/intents";
import { sha } from "../packages/core/src/router";

// One unused example for every visible catalog entry. This measures retrieval
// at catalog scale. The prompts have the same source as the training set.
const root = resolve("catalog/build");
const store = new Store(root, () => false);
const dir = "catalog/.work/evals/done/";
const labels = new Map<string, string[]>();
for (const file of readdirSync(dir).filter((f) =>
  /^batch-\d{3}\.json$/.test(f),
)) {
  for (const row of JSON.parse(readFileSync(dir + file, "utf8")).results) {
    assert.ok(!labels.has(row.id));
    labels.set(row.id, row.should_trigger);
  }
}
const normalized = (s: string) =>
  s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const training = new Set<string>();
const reserved = new Set<string>();
const tasks = new Map<string, string>();
for (const s of store.data.skills) {
  const split = splitExamples(s.id, labels.get(s.id) ?? []);
  for (const t of split.train) training.add(normalized(t));
  for (const t of split.reserved) reserved.add(normalized(t));
  tasks.set(s.id, split.reserved[1]);
}
for (const t of reserved) assert.ok(!training.has(t), "Training overlap");
for (const suite of ["routing", "generalization", "breadth"]) {
  const rows = readFileSync("benchmarks/" + suite + ".jsonl", "utf8")
    .trim()
    .split(/\r?\n/);
  for (const row of rows)
    assert.ok(
      !training.has(normalized(JSON.parse(row).task)),
      "Training overlap with " + suite,
    );
}
const { router, model } = await store.router(resolve("dist"));
assert.ok(model);
let first = 0,
  three = 0,
  total = 0,
  answered = 0,
  byName = 0;
const times: number[] = [];
try {
  for (const s of store.visible()) {
    const t = performance.now();
    const { results } = await router.find(tasks.get(s.id)!);
    times.push(performance.now() - t);
    total++;
    if (results.length) answered++;
    if (results[0]?.id === s.id) first++;
    if (results.some((r) => r.id === s.id)) three++;
    if (results.some((r) => r.name === s.name)) byName++;
    if (total % 100 === 0) console.error(total);
  }
  console.log(
    JSON.stringify({
      catalog: sha(readFileSync(root + "/catalog.json")),
      total,
      answered,
      first,
      three,
      byName,
      precision: first / answered,
      hit3: three / total,
      p95: Math.round(times.sort((a, b) => a - b)[Math.ceil(total * 0.95) - 1]),
    }),
  );
} finally {
  await model.close();
}
