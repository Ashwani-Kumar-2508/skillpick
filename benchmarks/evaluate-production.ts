import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encode } from "gpt-tokenizer";
import { Store } from "../packages/core/src/store";
import { sha } from "../packages/core/src/router";
import { checkPrivateSet, checkTrainingOverlap } from "./independence";

const loadJsonl = <T>(name: string): T[] =>
  readFileSync(`benchmarks/independent/${name}.jsonl`, "utf8")
    .trim()
    .split(/\r?\n/)
    .map((x) => JSON.parse(x) as T);

const start = performance.now();
const store = new Store(resolve("catalog/build"), () => false);
const visibleIds = new Set(store.visible().map((s) => s.id));
const { router, model } = await store.router(resolve("dist"));
if (!model) throw Error("Hybrid model required");

let coldMs = 0;
let maxTokens = 0;
let invalidIds = 0;
let duplicateRecs = 0;
let disabledRecs = 0;
const warmTimes: number[] = [];

async function query(task: string) {
  const t0 = performance.now();
  const reply = await router.find(task);
  const dt = performance.now() - t0;
  if (coldMs === 0) coldMs = performance.now() - start;
  else warmTimes.push(dt);
  maxTokens = Math.max(maxTokens, encode(JSON.stringify(reply)).length);
  const seen = new Set<string>();
  for (const r of reply.results) {
    if (!visibleIds.has(r.id)) {
      if (store.data.skills.some((s) => s.id === r.id)) disabledRecs++;
      else invalidIds++;
    }
    if (seen.has(r.id)) duplicateRecs++;
    seen.add(r.id);
  }
  return reply;
}

try {
  // 1. Positives (1050)
  const positives = loadJsonl<{ id: string; name: string; family: string; task: string }>("positives");
  checkTrainingOverlap(positives);
  checkPrivateSet(positives);
  let posAnswered = 0, posFirst = 0, posThree = 0, posByName = 0, posFamily1 = 0;
  for (const row of positives) {
    const { results } = await query(row.task);
    if (results.length) posAnswered++;
    if (results[0]?.id === row.id) posFirst++;
    if (results.some((r) => r.id === row.id)) posThree++;
    if (results.some((r) => r.name === row.name)) posByName++;
    if (store.data.skills.find((s) => s.id === results[0]?.id)?.family === row.family) posFamily1++;
  }

  // 2. Negatives (320)
  const negatives = loadJsonl<{ task: string }>("negatives");
  checkTrainingOverlap(negatives);
  checkPrivateSet(negatives);
  let negFalseHits = 0;
  for (const row of negatives) {
    const { results } = await query(row.task);
    if (results.length) negFalseHits++;
  }

  // 3. Website suite (313)
  const website = loadJsonl<{ category: string; task: string; accept: string[] }>("website-suite");
  let webFirst = 0, webThree = 0, webAnswered = 0;
  const webByCat: Record<string, { total: number; hit3: number }> = {};
  for (const row of website) {
    const { results } = await query(row.task);
    if (results.length) webAnswered++;
    if (row.accept.includes(results[0]?.name)) webFirst++;
    const hit = results.some((r) => row.accept.includes(r.name));
    if (hit) webThree++;
    webByCat[row.category] ??= { total: 0, hit3: 0 };
    webByCat[row.category].total++;
    if (hit) webByCat[row.category].hit3++;
  }

  // 4. Multi-intent suite (361)
  const multi = loadJsonl<{ task: string; goals: string[][] }>("multi-intent");
  let totalGoals = 0, coveredGoals = 0, fullMulti = 0;
  for (const row of multi) {
    const { results } = await query(row.task);
    const names = results.map((r) => r.name);
    let hits = 0;
    for (const g of row.goals) {
      totalGoals++;
      if (names.some((n) => g.includes(n))) {
        coveredGoals++;
        hits++;
      }
    }
    if (hits === row.goals.length) fullMulti++;
  }

  // 5. Ambiguous suite (220)
  const ambiguous = loadJsonl<{ task: string }>("ambiguous");
  let ambigAbstained = 0;
  for (const row of ambiguous) {
    const { results } = await query(row.task);
    if (results.length === 0) ambigAbstained++;
  }

  // 6. Typos suite (210)
  const typos = loadJsonl<{ task: string; accept: string[] }>("typos");
  let typoHit1 = 0, typoHit3 = 0;
  for (const row of typos) {
    const { results } = await query(row.task);
    if (row.accept.includes(results[0]?.name)) typoHit1++;
    if (results.some((r) => row.accept.includes(r.name))) typoHit3++;
  }

  // 7. Multilingual suite (315 across 9 languages)
  const multiLang = loadJsonl<{ lang: string; task: string; accept: string[] }>("multilingual");
  const langStats: Record<string, { total: number; hit1: number; hit3: number; answered: number }> = {};
  for (const row of multiLang) {
    const { results } = await query(row.task);
    langStats[row.lang] ??= { total: 0, hit1: 0, hit3: 0, answered: 0 };
    langStats[row.lang].total++;
    if (results.length) langStats[row.lang].answered++;
    if (row.accept.includes(results[0]?.name)) langStats[row.lang].hit1++;
    if (results.some((r) => row.accept.includes(r.name))) langStats[row.lang].hit3++;
  }

  const sortedWarm = [...warmTimes].sort((a, b) => a - b);
  const p95ms = sortedWarm[Math.ceil(0.95 * sortedWarm.length) - 1];
  const peakMiB = process.resourceUsage().maxRSS / 1024;

  const summary = {
    catalog: sha(readFileSync(resolve("catalog/build/catalog.json"))),
    positives: {
      total: positives.length,
      answered: posAnswered,
      first: posFirst,
      three: posThree,
      byName: posByName,
      precisionAnswered: +(posFirst / posAnswered * 100).toFixed(2),
      hit1: +(posFirst / positives.length * 100).toFixed(2),
      hit3: +(posThree / positives.length * 100).toFixed(2),
      byNameHit3: +(posByName / positives.length * 100).toFixed(2),
      family1: +(posFamily1 / positives.length * 100).toFixed(2),
    },
    negatives: {
      total: negatives.length,
      falseHits: negFalseHits,
      fpr: +(negFalseHits / negatives.length * 100).toFixed(2),
    },
    website: {
      total: website.length,
      answered: webAnswered,
      hit1: +(webFirst / website.length * 100).toFixed(2),
      hit3: +(webThree / website.length * 100).toFixed(2),
      byCategory: Object.fromEntries(
        Object.entries(webByCat).map(([k, v]) => [k, +(v.hit3 / v.total * 100).toFixed(1)]),
      ),
    },
    multiIntent: {
      totalPrompts: multi.length,
      totalGoals,
      coveredGoals,
      goalCoverage: +(coveredGoals / totalGoals * 100).toFixed(2),
      fullPromptCoverage: +(fullMulti / multi.length * 100).toFixed(2),
    },
    ambiguous: {
      total: ambiguous.length,
      abstained: ambigAbstained,
      abstentionRate: +(ambigAbstained / ambiguous.length * 100).toFixed(2),
    },
    typos: {
      total: typos.length,
      hit1: +(typoHit1 / typos.length * 100).toFixed(2),
      hit3: +(typoHit3 / typos.length * 100).toFixed(2),
    },
    multilingual: Object.fromEntries(
      Object.entries(langStats).map(([k, v]) => [
        k,
        {
          total: v.total,
          hit1: +(v.hit1 / v.total * 100).toFixed(1),
          hit3: +(v.hit3 / v.total * 100).toFixed(1),
          answered: v.answered,
        },
      ]),
    ),
    resources: {
      coldMs: Math.round(coldMs),
      p95ms: Math.round(p95ms),
      peakMiB: +peakMiB.toFixed(1),
      maxTokens,
    },
    safety: {
      invalidIds,
      duplicateRecs,
      disabledRecs,
    },
  };

  mkdirSync("benchmarks/reports", { recursive: true });
  writeFileSync("benchmarks/reports/production-results.json", JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await model.close();
}
