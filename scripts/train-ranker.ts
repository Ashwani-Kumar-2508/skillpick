// Fit the learned ranker (packages/core/ranker.json) from feature dumps
// produced by scripts/dump-ranker-features.ts.
//
//   tsx scripts/train-ranker.ts --train a.json,b.json --val c.json \
//     [--hidden 2] [--l2 1e-3] [--out packages/core/ranker.json]
//
// Training rows are the reserved catalog slots 0 and 2 plus authored
// unrelated prompts. Frozen evaluation sets and the catalog-holdout slot
// (slot1) are refused: they must only ever be measured.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { informative, tokens } from "../packages/core/src/evidence";
import {
  promoteNamed,
  featurize,
  queryFeatures,
  candidateFeatures,
  rankCandidates,
  type CandidateSignals,
  type RankerWeights,
  type StageWeights,
} from "../packages/core/src/ranker";

type Cand = CandidateSignals & { id: string; family: string };
type Row = { task: string; id: string | null; terms: number; candidates: Cand[] };

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i < 0 ? undefined : process.argv[i + 1];
};
const load = (files: string) =>
  files.split(",").flatMap((f) => {
    if (/[\\/]frozen[\\/]|slot1/.test(f))
      throw Error("Refusing to train on frozen or holdout data: " + f);
    return JSON.parse(readFileSync(f, "utf8")) as Row[];
  });
const train = load(arg("--train")!),
  val = load(arg("--val")!);
// Dumps predate nameSize; derive it from the catalog.
const names = new Map(
  new Store(resolve("catalog/build"), () => false).data.skills.map((s) => [
    s.id,
    tokens(s.name).filter(informative).length,
  ]),
);
for (const r of [...train, ...val])
  for (const c of r.candidates) {
    c.nameSize = names.get(c.id) ?? 0;
    // The dump records the rule-based cascade's answer for the same prompt.
    const at = (r as { baseline?: string[] }).baseline?.indexOf(c.id) ?? -1;
    c.cascade = at < 0 ? 0 : 1 / (1 + at);
  }
const out = arg("--out") ?? "packages/core/ranker.json";
const hidden = Number(arg("--hidden") ?? 2);
const epochs = Number(arg("--epochs") ?? 600);
const l2 = Number(arg("--l2") ?? 1e-3);
let seed = Number(arg("--seed") ?? 7);
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648 - 0.5;
};

interface Example {
  rows: number[][];
  query: number[];
  target: number;
}

function fit(xs: Example[], features: string[], query: string[]): StageWeights {
  const F = features.length,
    Q = query.length;
  const stats = (vs: number[][], n: number) => {
    const mean = Array(n).fill(0),
      scale = Array(n).fill(0);
    for (const v of vs) for (let k = 0; k < n; k++) mean[k] += v[k] / vs.length;
    for (const v of vs)
      for (let k = 0; k < n; k++) scale[k] += (v[k] - mean[k]) ** 2 / vs.length;
    return { mean, scale: scale.map((x) => Math.sqrt(x) || 1) };
  };
  const cs = stats(xs.flatMap((x) => x.rows), F),
    qs = stats(xs.map((x) => x.query), Q);
  const w: StageWeights = {
    features,
    query,
    hidden,
    mean: cs.mean,
    scale: cs.scale,
    w1: Array.from({ length: hidden }, () => Array.from({ length: F }, () => rand() * 0.4)),
    b1: Array(hidden).fill(0),
    w2: Array.from({ length: hidden }, () => rand() * 0.4),
    b2: 0,
    nullW: Array(Q).fill(0),
    nullB: 0,
    qMean: qs.mean,
    qScale: qs.scale,
  };
  const norm = xs.map((x) => ({
    rows: x.rows.map((r) => r.map((v, k) => (v - w.mean[k]) / w.scale[k])),
    query: x.query.map((v, k) => (v - w.qMean[k]) / w.qScale[k]),
    target: x.target,
  }));
  const flat = () => [...w.w1.flat(), ...w.b1, ...w.w2, w.b2, ...w.nullW, w.nullB];
  const assign = (p: number[]) => {
    let i = 0;
    for (let h = 0; h < hidden; h++) for (let k = 0; k < F; k++) w.w1[h][k] = p[i++];
    for (let h = 0; h < hidden; h++) w.b1[h] = p[i++];
    for (let h = 0; h < hidden; h++) w.w2[h] = p[i++];
    w.b2 = p[i++];
    for (let k = 0; k < Q; k++) w.nullW[k] = p[i++];
    w.nullB = p[i++];
  };
  const theta = flat();
  const m = Array(theta.length).fill(0),
    v = Array(theta.length).fill(0);
  const lr = 0.02,
    beta1 = 0.9,
    beta2 = 0.999;
  for (let epoch = 1; epoch <= epochs; epoch++) {
    const gw1 = Array.from({ length: hidden }, () => Array(F).fill(0));
    const gb1 = Array(hidden).fill(0),
      gw2 = Array(hidden).fill(0),
      gn = Array(Q).fill(0);
    let gb2 = 0,
      gnb = 0,
      loss = 0;
    for (const x of norm) {
      const acts = x.rows.map((r) =>
        w.w1.map((wh, h) => {
          let a = w.b1[h];
          for (let k = 0; k < F; k++) a += wh[k] * r[k];
          return Math.tanh(a);
        }),
      );
      const z = acts.map((t) => w.b2 + t.reduce((s, th, h) => s + w.w2[h] * th, 0));
      const z0 = w.nullB + x.query.reduce((s, q, k) => s + w.nullW[k] * q, 0);
      const top = Math.max(z0, ...z);
      const e = z.map((zz) => Math.exp(zz - top)),
        e0 = Math.exp(z0 - top);
      const total = e0 + e.reduce((a, b) => a + b, 0);
      const p = e.map((y) => y / total),
        p0 = e0 / total;
      loss -= Math.log(Math.max(1e-12, x.target < 0 ? p0 : p[x.target]));
      const d0 = p0 - (x.target < 0 ? 1 : 0);
      gnb += d0;
      for (let k = 0; k < Q; k++) gn[k] += d0 * x.query[k];
      for (let j = 0; j < z.length; j++) {
        const d = p[j] - (j === x.target ? 1 : 0);
        if (Math.abs(d) < 1e-7) continue;
        gb2 += d;
        for (let h = 0; h < hidden; h++) {
          const t = acts[j][h];
          gw2[h] += d * t;
          const da = d * w.w2[h] * (1 - t * t);
          gb1[h] += da;
          const row = x.rows[j],
            g = gw1[h];
          for (let k = 0; k < F; k++) g[k] += da * row[k];
        }
      }
    }
    const n = norm.length;
    const grad = [
      ...gw1.flat().map((g, i) => g / n + l2 * theta[i]),
      ...gb1.map((g) => g / n),
      ...gw2.map((g, h) => g / n + l2 * w.w2[h]),
      gb2 / n,
      ...gn.map((g, k) => g / n + l2 * w.nullW[k]),
      gnb / n,
    ];
    for (let i = 0; i < theta.length; i++) {
      m[i] = beta1 * m[i] + (1 - beta1) * grad[i];
      v[i] = beta2 * v[i] + (1 - beta2) * grad[i] ** 2;
      const mh = m[i] / (1 - beta1 ** epoch),
        vh = v[i] / (1 - beta2 ** epoch);
      theta[i] -= (lr * mh) / (Math.sqrt(vh) + 1e-8);
    }
    assign(theta);
    if (epoch % 200 === 0) console.error("epoch", epoch, "loss", (loss / n).toFixed(4));
  }
  const round = (x: number) => +x.toPrecision(6);
  return {
    ...w,
    mean: w.mean.map(round),
    scale: w.scale.map(round),
    w1: w.w1.map((r) => r.map(round)),
    b1: w.b1.map(round),
    w2: w.w2.map(round),
    b2: round(w.b2),
    nullW: w.nullW.map(round),
    nullB: round(w.nullB),
    qMean: w.qMean.map(round),
    qScale: w.qScale.map(round),
  };
}

const vectorize = (
  list: Cand[],
  terms: number,
  features: readonly string[],
  query: readonly string[],
) => {
  const f = featurize(list, terms);
  return {
    rows: f.rows.map((r) => features.map((k) => r[k])),
    query: query.map((k) => f.query[k]),
  };
};

const xs: Example[] = [];
for (const r of train) {
  if (!r.candidates.length) continue;
  const target = r.id ? r.candidates.findIndex((c) => c.id === r.id) : -1;
  if (r.id && target < 0) continue; // retrieval miss: nothing to rank
  xs.push({
    ...vectorize(r.candidates, r.terms, candidateFeatures, queryFeatures),
    target,
  });
}
const weights: RankerWeights = {
  version: 2,
  stage1: fit(xs, [...candidateFeatures], [...queryFeatures]),
  // Fixed from the fusion study on validation data: 0.05 left validation
  // FPR at 4.9%, 0.10 and 0.15 both gave 2.8% with no loss on positives.
  suppress: 0.1,
  answer: 0.5,
  alternative: 0.1,
};

let promote = true;
export function evaluate(data: Row[], answer: number, alternative: number) {
  let pos = 0,
    neg = 0,
    answered = 0,
    first = 0,
    three = 0,
    falsePos = 0;
  for (const r of data) {
    if (r.id) pos++;
    else neg++;
    if (!r.candidates.length) continue;
    const ranked = rankCandidates(weights, r.candidates, r.terms);
    const order = promote ? promoteNamed(ranked, r.candidates) : ranked;
    if (order[0][0] < answer) continue;
    const picks: Cand[] = [];
    for (const [p, i] of order) {
      if (picks.length >= 3 || (picks.length && p < alternative)) break;
      if (picks.some((c) => c.family === r.candidates[i].family)) continue;
      picks.push(r.candidates[i]);
    }
    if (!r.id) {
      falsePos++;
      continue;
    }
    answered++;
    if (picks[0].id === r.id) first++;
    if (picks.some((c) => c.id === r.id)) three++;
  }
  const f = (x: number) => +x.toFixed(4);
  return {
    pos,
    neg,
    answered,
    hit1: f(first / pos),
    precision: f(first / Math.max(1, answered)),
    hit3: f(three / pos),
    fpr: f(neg ? falsePos / neg : 0),
  };
}
// Lowest-risk answer threshold: validation FPR at most 3% (headroom under
// the 5% production limit), then best accuracy with a precision bonus.
let best = { answer: 0.5, score: -1 };
for (let t = 0.05; t <= 0.9; t += 0.01) {
  const r = evaluate(val, t, 0.1);
  if (r.fpr > 0.03) continue;
  const score = r.hit1 + 0.25 * r.precision;
  if (score > best.score) best = { answer: +t.toFixed(2), score };
}
weights.answer = best.answer;
let alt = { alternative: 0.1, hit3: -1 };
for (const a of [0.02, 0.03, 0.05, 0.08, 0.1, 0.15, 0.2]) {
  const r = evaluate(val, weights.answer, a);
  if (r.hit3 > alt.hit3 + 0.002) alt = { alternative: a, hit3: r.hit3 };
}
weights.alternative = alt.alternative;
promote = false;
const withoutNamed = evaluate(val, weights.answer, weights.alternative);
promote = true;
console.log(
  JSON.stringify({
    withoutNamed,
    answer: weights.answer,
    alternative: weights.alternative,
    train: evaluate(train, weights.answer, weights.alternative),
    val: evaluate(val, weights.answer, weights.alternative),
  }),
);
writeFileSync(out, JSON.stringify(weights) + "\n");
