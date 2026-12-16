// Offline feature dump for the learned ranker. Runs the production router
// (normalization, exclusions, eligibility) and records the candidate
// shortlist AdaptiveIndex builds for every prompt.
//
// Usage: tsx scripts/dump-ranker-features.ts <split> <out.json>
//   split: slot0 | slot2 | slot1 | file:<jsonl>
// slot0 and slot2 are reserved examples never embedded into runtime
// artifacts. slot1 is the catalog-holdout test slot: dump it only for
// final measurement, never for fitting.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { splitExamples } from "../packages/core/src/intents";

const [split, out] = process.argv.slice(2);
if (!split || !out) throw Error("usage: <split> <out.json>");
const store = new Store(resolve("catalog/build"), () => false);
const rows: { task: string; id: string | null }[] = [];
if (split.startsWith("file:")) {
  for (const line of readFileSync(split.slice(5), "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const x = JSON.parse(line);
    rows.push({ task: x.task, id: x.id ?? null });
  }
} else {
  const slot = { slot0: 0, slot1: 1, slot2: 2 }[split];
  if (slot === undefined) throw Error("unknown split");
  const dir = "catalog/.work/evals/done/";
  const labels = new Map<string, string[]>();
  for (const f of readdirSync(dir).filter((f) => /^batch-\d{3}\.json$/.test(f)))
    for (const r of JSON.parse(readFileSync(dir + f, "utf8")).results)
      labels.set(r.id, r.should_trigger);
  for (const s of store.visible())
    rows.push({
      task: splitExamples(s.id, labels.get(s.id) ?? []).reserved[slot],
      id: s.id,
    });
}
const { router, model } = await store.router(resolve("dist"));
if (!model || !router.adaptive) throw Error("Hybrid runtime required");
const adaptive = router.adaptive;
adaptive.ranker = undefined;
const dump: unknown[] = [];
try {
  for (const [n, row] of rows.entries()) {
    let best: { q: string; shortlist: unknown } | undefined;
    adaptive.trace = (q, shortlist) => {
      if (!best || q.length >= best.q.length) best = { q, shortlist };
    };
    const reply = await router.find(row.task);
    const sl = best?.shortlist as
      | ReturnType<typeof adaptive.collect>
      | undefined;
    dump.push({
      task: row.task,
      id: row.id,
      baseline: reply.results.map((r) => r.id),
      baselineConfidence: reply.results.map((r) => r.confidence),
      terms: sl?.terms ?? 0,
      candidates:
        sl?.list.map((c) => ({
          id: c.s.id,
          skill: c.s.name,
          family: c.s.family,
          ...c.signals,
        })) ?? [],
    });
    if ((n + 1) % 200 === 0) console.error(n + 1, rows.length);
  }
} finally {
  await model.close();
}
writeFileSync(out, JSON.stringify(dump));
console.log(out, dump.length);
