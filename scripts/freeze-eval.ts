// Freeze an authored evaluation set into benchmarks/frozen/<version>/ with
// sha256 fingerprints. benchmarks/frozen.ts refuses to run on edited files.
//
// Usage: tsx scripts/freeze-eval.ts <authored-dir> <version> <negatives.jsonl>
//   <authored-dir>/out-pos-*.jsonl  {id, level, task}
//   <authored-dir>/out-web*.jsonl   {category, task, accept, goals?}
//   <negatives.jsonl>               {kind, task}
// Prompts that duplicate (after normalization) any training example, any
// earlier frozen version or each other are dropped and counted.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { splitExamples } from "../packages/core/src/intents";

const [src, version, negFile] = process.argv.slice(2);
if (!src || !version || !negFile) throw Error("usage: <dir> <version> <negatives>");
const out = "benchmarks/frozen/" + version + "/";
if (existsSync(out + "MANIFEST.json")) throw Error(out + " is already frozen");
mkdirSync(out, { recursive: true });
const store = new Store(resolve("catalog/build"), () => false);
const vis = new Map(store.visible().map((s) => [s.id, s]));
const lines = (f: string) =>
  readFileSync(f, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
const files = (re: RegExp) => readdirSync(src).filter((f) => re.test(f)).sort().map((f) => src + "/" + f);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// Everything the router or ranker may have learned from, plus older sets.
const seen = new Set<string>();
const dir = "catalog/.work/evals/done/";
for (const f of readdirSync(dir).filter((f) => /^batch-\d{3}\.json$/.test(f)))
  for (const r of JSON.parse(readFileSync(dir + f, "utf8")).results)
    if (r.should_trigger?.length === 10)
      for (const t of splitExamples(r.id, r.should_trigger).train) seen.add(norm(t));
for (const v of readdirSync("benchmarks/frozen"))
  for (const f of ["positives.jsonl", "negatives.jsonl", "website.jsonl"])
    if (existsSync(`benchmarks/frozen/${v}/${f}`))
      for (const r of lines(`benchmarks/frozen/${v}/${f}`)) seen.add(norm(r.task));
let dropped = 0;
const uniq = <T extends { task: string }>(xs: T[]) =>
  xs.filter((x) => {
    const k = norm(x.task);
    if (!k || seen.has(k)) return void dropped++;
    seen.add(k);
    return true;
  });
const positives = uniq(
  files(/^out-pos-\d+\.jsonl$/)
    .flatMap(lines)
    .filter((r) => vis.has(r.id))
    .map((r) => {
      const s = vis.get(r.id)!;
      const name = s.name.toLowerCase().replace(/[-_]/g, " ");
      return {
        id: r.id,
        name: s.name,
        family: s.family,
        level: r.level,
        names_skill: name.length > 3 && r.task.toLowerCase().replace(/[-_]/g, " ").includes(name),
        task: r.task,
      };
    }),
);
const negatives = uniq(lines(negFile).map((r) => ({ kind: r.kind, task: r.task })));
const website = uniq(
  files(/^out-web.*\.jsonl$/)
    .flatMap(lines)
    .filter((r) => r.accept?.length && [...r.accept, ...(r.goals ?? []).flat()].every((id: string) => vis.has(id)))
    .map((r) => ({ category: r.category, task: r.task, accept: r.accept, ...(r.goals ? { goals: r.goals } : {}) })),
);
const sha256: Record<string, string> = {};
for (const [name, xs] of [["positives", positives], ["negatives", negatives], ["website", website]] as const) {
  const body = xs.map((x) => JSON.stringify(x)).join("\n") + "\n";
  writeFileSync(out + name + ".jsonl", body);
  sha256[name + ".jsonl"] = createHash("sha256").update(body).digest("hex");
}
writeFileSync(
  out + "MANIFEST.json",
  JSON.stringify(
    {
      version: "frozen-" + version,
      status: "frozen",
      created: new Date().toISOString().slice(0, 10),
      catalog: createHash("sha256").update(readFileSync("catalog/build/catalog.json")).digest("hex"),
      provenance:
        "Authored by separate LLM writer agents (not human-validated) that saw only skill id/name/description (positives, website) or nothing (negatives); they never saw router code, training data or other benchmarks. Skills sampled with scripts/sample-eval.ts. Website labels were assigned by the writer.",
      rules:
        "Do not tune against this set. Measure once per release candidate. If results here drive further changes, mark it retired-to-development and freeze a new version.",
      dropped_duplicates: dropped,
      counts: { positives: positives.length, negatives: negatives.length, website: website.length },
      sha256,
    },
    null,
    2,
  ) + "\n",
);
console.log({ positives: positives.length, negatives: negatives.length, website: website.length, dropped });
