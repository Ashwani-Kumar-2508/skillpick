import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { splitExamples } from "../packages/core/src/intents";
import { cosine, options } from "../packages/core/src/router";
import { loadIndex } from "../packages/core/src/load-index";
import { informative } from "../packages/core/src/evidence";
import { priority, visible } from "../packages/core/src/tiers";

const root = resolve("catalog/build");
const store = new Store(root, () => false);
const dir = "catalog/.work/evals/done/";
const labels = new Map<string, string[]>();
for (const file of readdirSync(dir).filter((f) => /^batch-\d{3}\.json$/.test(f))) {
  for (const row of JSON.parse(readFileSync(dir + file, "utf8")).results) {
    labels.set(row.id, row.should_trigger);
  }
}

const tasks = new Map<string, string>();
for (const s of store.data.skills) {
  const split = splitExamples(s.id, labels.get(s.id) ?? []);
  tasks.set(s.id, split.reserved[1]);
}

const manifest = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8"));
const digest = manifest.files.find((f: { path: string }) => f.path === "chunks.json")?.sha256;
const adaptive = await loadIndex(
  resolve("dist"),
  store.data.skills,
  resolve(root, "chunks.json"),
  digest,
);

const b = readFileSync(resolve(root, "vectors.f32"));
const vectors = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
const { router, model } = await store.router(resolve("dist"));
if (!model) throw Error("Model required");

const eligible = store.visible();
const byId = new Map(eligible.map((s) => [s.id, s]));

const recallAt = {
  dense: { 1: 0, 3: 0, 5: 0, 10: 0, 20: 0, 50: 0, 100: 0 },
  intent: { 1: 0, 3: 0, 5: 0, 10: 0, 20: 0, 50: 0, 100: 0 },
  vocab: { 1: 0, 3: 0, 5: 0, 10: 0, 20: 0, 50: 0, 100: 0 },
  pool: { 1: 0, 3: 0, 5: 0, 10: 0, 20: 0, 50: 0, 100: 0 },
  rrfAll: { 1: 0, 3: 0, 5: 0, 10: 0, 20: 0, 50: 0, 100: 0 },
};

const categories: Record<string, number> = {};
const inc = (cat: string) => {
  categories[cat] = (categories[cat] ?? 0) + 1;
};

const failures: unknown[] = [];
let total = 0,
  first = 0,
  three = 0,
  answered = 0;

for (const s of eligible) {
  total++;
  const q = tasks.get(s.id)!;
  const qLower = q.toLowerCase().trim().replace(/\s+/g, " ");
  const query = await model.embed(qLower);
  const learned = adaptive.vocabulary?.search(qLower);
  const cap = adaptive.capabilities.search(qLower);

  const overlap = new Float32Array(
    store.data.skills.reduce((n, x) => n + x.chunk_ids.length, 0),
  );
  let totalWeight = 0;
  for (const term of new Set(options.tokenize(qLower))) {
    const posting = (adaptive as any).postings.get(term);
    if (!posting) continue;
    const w = Math.log((1 + store.data.skills.length) / (1 + posting.frequency));
    totalWeight += w;
    for (const i of posting.chunks) overlap[i] += w;
  }

  const scored = eligible.map((cand) => {
    let dense = 0,
      header = 0,
      best = 0,
      firstLex = 0;
    for (const [j, k] of cand.chunk_ids.entries()) {
      const i = Number(k);
      const sim = cosine(query, vectors.subarray(i * 384, (i + 1) * 384));
      const lex = totalWeight ? overlap[i] / totalWeight : 0;
      if (j === 0) {
        header = sim;
        firstLex = lex;
      }
      if (lex > best) best = lex;
      dense = Math.max(dense, sim);
    }
    const evidence = 0.4 * firstLex + 0.6 * best;
    const hit = cap.hits.get(cand.id);
    const boost = hit && hit.words.length >= 2 ? 0.14 * Math.min(1, hit.score) : 0;
    const intent = adaptive.intents?.similarity(cand.id, query) ?? 0;
    const retrieval = 0.35 * header + 0.65 * dense + 0.6 * evidence + boost;
    const support = learned?.get(cand.id) ?? 0;
    const score = retrieval + Math.max(0, intent - 0.7) * 1.25 + 0.009 * support;
    const consensus = intent + 0.2 * header + 0.6 * dense + 0.01 * support;
    return {
      id: cand.id,
      name: cand.name,
      family: cand.family,
      dense,
      header,
      evidence,
      intent,
      support,
      boost,
      score,
      consensus,
      excluded: cap.excluded.has(cand.id),
      p: priority(cand),
    };
  });

  const byDense = [...scored].sort((a, b) => b.dense - a.dense).map((x) => x.id);
  const byIntent = [...scored].sort((a, b) => b.intent - a.intent).map((x) => x.id);
  const byVocab = [...scored].sort((a, b) => b.support - a.support).map((x) => x.id);
  const byPool = [...scored]
    .filter((x) => !x.excluded)
    .sort((a, b) => b.score - a.score || a.p - b.p || a.id.localeCompare(b.id))
    .map((x) => x.id);

  // Check RRF across dense, intent, vocab, evidence
  const rrfScores = new Map<string, number>();
  for (const list of [byDense, byIntent, byVocab]) {
    list.slice(0, 100).forEach((id, i) => {
      rrfScores.set(id, (rrfScores.get(id) ?? 0) + 1 / (61 + i));
    });
  }
  const byRrf = [...rrfScores.keys()].sort((a, b) => rrfScores.get(b)! - rrfScores.get(a)!);

  const ks = [1, 3, 5, 10, 20, 50, 100] as const;
  for (const k of ks) {
    if (byDense.slice(0, k).includes(s.id)) recallAt.dense[k]++;
    if (byIntent.slice(0, k).includes(s.id)) recallAt.intent[k]++;
    if (byVocab.slice(0, k).includes(s.id)) recallAt.vocab[k]++;
    if (byPool.slice(0, k).includes(s.id)) recallAt.pool[k]++;
    if (byRrf.slice(0, k).includes(s.id)) recallAt.rrfAll[k]++;
  }

  const reply = await router.find(q);
  if (reply.results.length) answered++;
  if (reply.results[0]?.id === s.id) first++;
  if (reply.results.some((r) => r.id === s.id)) three++;

  if (reply.results[0]?.id !== s.id) {
    const exp = scored.find((x) => x.id === s.id)!;
    const poolRank = byPool.indexOf(s.id) + 1;
    const denseRank = byDense.indexOf(s.id) + 1;
    const intentRank = byIntent.indexOf(s.id) + 1;
    const top1 = reply.results[0];
    const top1Scored = top1 ? scored.find((x) => x.id === top1.id) : undefined;

    let cause = "unknown";
    if (exp.excluded) {
      cause = "3_incorrectly_filtered_by_exclusion";
    } else if (!reply.results.length) {
      cause = "4_confidence_threshold_or_abstention";
    } else if (poolRank === 0 || poolRank > 24) {
      cause = "1_never_entered_top24_candidate_pool";
    } else if (top1 && top1.name === s.name) {
      cause = "13_catalog_duplicate_name_same_skill";
    } else if (top1Scored && top1Scored.family === s.family) {
      cause = "6_same_family_competing_skill";
    } else if (poolRank <= 24 && !reply.results.some((r) => r.id === s.id)) {
      cause = "2_entered_pool_but_ranked_poorly_or_dropped";
    } else if (reply.results.some((r) => r.id === s.id)) {
      cause = "2_in_top3_but_not_first";
    }
    inc(cause);
    if (failures.length < 150) {
      failures.push({
        prompt: q,
        expected: { id: s.id, name: s.name, family: s.family },
        actual: reply.results.map((r) => ({ id: r.id, name: r.name, confidence: r.confidence, why: r.why })),
        ranks: { poolRank, denseRank, intentRank },
        expectedSignals: {
          dense: +exp.dense.toFixed(3),
          header: +exp.header.toFixed(3),
          intent: +exp.intent.toFixed(3),
          evidence: +exp.evidence.toFixed(3),
          support: +exp.support.toFixed(2),
          score: +exp.score.toFixed(3),
          consensus: +exp.consensus.toFixed(3),
        },
        top1Signals: top1Scored
          ? {
              dense: +top1Scored.dense.toFixed(3),
              header: +top1Scored.header.toFixed(3),
              intent: +top1Scored.intent.toFixed(3),
              evidence: +top1Scored.evidence.toFixed(3),
              support: +top1Scored.support.toFixed(2),
              score: +top1Scored.score.toFixed(3),
              consensus: +top1Scored.consensus.toFixed(3),
            }
          : null,
        cause,
      });
    }
  }
  if (total % 200 === 0) console.error(`Analyzed ${total}/${eligible.length}`);
}

await model.close();

const fmtRecall = (obj: Record<number, number>) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, +(v / total * 100).toFixed(2)]));

const report = {
  total,
  answered,
  first,
  three,
  precision: +(first / answered * 100).toFixed(2),
  hit3: +(three / total * 100).toFixed(2),
  recallPercent: {
    dense: fmtRecall(recallAt.dense),
    intent: fmtRecall(recallAt.intent),
    vocab: fmtRecall(recallAt.vocab),
    pool: fmtRecall(recallAt.pool),
    rrfAll: fmtRecall(recallAt.rrfAll),
  },
  failureCategories: categories,
  sampleFailures: failures.slice(0, 60),
};

mkdirSync("benchmarks/reports", { recursive: true });
writeFileSync("benchmarks/reports/failure-analysis.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, sampleFailures: undefined }, null, 2));
