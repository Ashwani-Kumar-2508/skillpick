// A small learned ranker over the retrieval signals AdaptiveIndex already
// computes. It replaces hand-tuned score combinations with weights fitted
// offline (scripts/train-ranker.ts) on prompts the runtime never indexes.
//
// The model is listwise: every candidate gets a score from a one-hidden-layer
// network, and an extra "none" option gets a score from query-level signals.
// A softmax over [none, ...candidates] gives the probability that each
// candidate is the right skill, or that no skill applies.
//
// Exemplar-similarity and cross-encoder features were evaluated and dropped:
// on held-out validation they added < 1 point of top-1 accuracy (see
// docs/PRODUCTION_READINESS.md), not worth a 3 MB artifact or extra latency.

export interface CandidateSignals {
  score: number;
  header: number;
  dense: number;
  first: number;
  best: number;
  intent: number;
  support: number;
  capability: number;
  capWords: number;
  name: number;
  exact: number;
  linked: boolean;
  // Position in the rule-based cascade's answer: 1 for its first pick,
  // 1/2, 1/3 for alternatives, 0 when it did not pick this skill.
  cascade?: number;
  // Informative words in the skill name (not a model input).
  nameSize?: number;
}

export const candidateFeatures = [
  "header",
  "dense",
  "first",
  "best",
  "intent",
  "intent_gap",
  "dense_gap",
  "header_gap",
  "support_log",
  "support_share",
  "capability",
  "capability_words",
  // Name and exact-phrase matches are deliberately not model inputs: the
  // authored training prompts avoid skill names, so a name match in them
  // usually belongs to a different skill and the weights learn to penalize
  // it. promoteNamed() handles named requests explicitly instead.
  "score_gap",
  "intent_rank",
  "dense_rank",
  "support_rank",
  "score_rank",
  "linked",
  "cascade",
  "cascade_first",
] as const;

export const queryFeatures = [
  "max_intent",
  "max_dense",
  "max_header",
  "max_support_log",
  "max_best",
  "terms",
  "intent_margin",
  "cascade_answered",
] as const;

export type FeatureName =
  | (typeof candidateFeatures)[number]
  | (typeof queryFeatures)[number];

export interface StageWeights {
  features: string[]; // candidate feature names, in input order
  query: string[]; // query feature names for the "none" option
  hidden: number;
  mean: number[];
  scale: number[];
  w1: number[][]; // hidden x features
  b1: number[];
  w2: number[];
  b2: number;
  nullW: number[];
  nullB: number;
  qMean: number[];
  qScale: number[];
}

export interface RankerWeights {
  version: 2;
  stage1: StageWeights;
  // Decision thresholds, chosen on validation data only. `suppress`: when
  // no candidate reaches it the request is treated as unrelated.
  suppress: number;
  answer: number;
  alternative: number;
}

function ranks(values: number[]) {
  const order = values
    .map((v, i) => [v, i] as const)
    .sort((a, b) => b[0] - a[0]);
  const out = new Array<number>(values.length);
  order.forEach(([, i], r) => (out[i] = 1 / (1 + r)));
  return out;
}

export function featurize(list: CandidateSignals[], terms: number) {
  const max = (f: (c: CandidateSignals) => number) =>
    list.reduce((m, c) => Math.max(m, f(c)), -Infinity);
  const second = (f: (c: CandidateSignals) => number) => {
    const xs = list.map(f).sort((a, b) => b - a);
    return (xs[0] ?? 0) - (xs[1] ?? 0);
  };
  const maxIntent = max((c) => c.intent),
    maxDense = max((c) => c.dense),
    maxHeader = max((c) => c.header),
    maxSupport = Math.max(0, max((c) => c.support)),
    maxScore = max((c) => c.score),
    maxBest = max((c) => c.best);
  const intentRank = ranks(list.map((c) => c.intent)),
    denseRank = ranks(list.map((c) => c.dense)),
    supportRank = ranks(list.map((c) => c.support)),
    scoreRank = ranks(list.map((c) => c.score));
  const rows = list.map(
    (c, i): Record<string, number> => ({
      header: c.header,
      dense: c.dense,
      first: c.first,
      best: c.best,
      intent: c.intent,
      intent_gap: c.intent - maxIntent,
      dense_gap: c.dense - maxDense,
      header_gap: c.header - maxHeader,
      support_log: Math.log1p(Math.max(0, c.support)),
      support_share: maxSupport > 0 ? c.support / maxSupport : 0,
      capability: Math.min(2, c.capability),
      capability_words: c.capWords >= 2 ? 1 : 0,
      name: c.name,
      exact_phrase: c.exact === 2 ? 1 : 0,
      exact_single: c.exact === 1 ? 1 : 0,
      score_gap: c.score - maxScore,
      intent_rank: intentRank[i],
      dense_rank: denseRank[i],
      support_rank: supportRank[i],
      score_rank: scoreRank[i],
      linked: c.linked ? 1 : 0,
      cascade: c.cascade ?? 0,
      cascade_first: c.cascade === 1 ? 1 : 0,
    }),
  );
  const query: Record<string, number> = {
    max_intent: maxIntent,
    max_dense: maxDense,
    max_header: maxHeader,
    max_support_log: Math.log1p(maxSupport),
    max_best: maxBest,
    terms: Math.min(12, terms) / 12,
    intent_margin: second((c) => c.intent),
    cascade_answered: list.some((c) => (c.cascade ?? 0) > 0) ? 1 : 0,
  };
  return { rows, query };
}

export function stageLogits(
  w: StageWeights,
  rows: Record<string, number>[],
  query: Record<string, number>,
) {
  const logits = rows.map((row) => {
    let out = w.b2;
    for (let h = 0; h < w.hidden; h++) {
      let a = w.b1[h];
      const wh = w.w1[h];
      for (let k = 0; k < w.features.length; k++)
        a += wh[k] * ((row[w.features[k]] - w.mean[k]) / w.scale[k]);
      out += w.w2[h] * Math.tanh(a);
    }
    return out;
  });
  let none = w.nullB;
  for (let k = 0; k < w.query.length; k++)
    none += w.nullW[k] * ((query[w.query[k]] - w.qMean[k]) / w.qScale[k]);
  return { logits, none };
}

export function softmax(logits: number[], none: number) {
  const top = Math.max(none, ...logits);
  const exp = logits.map((x) => Math.exp(x - top));
  const noneExp = Math.exp(none - top);
  const total = noneExp + exp.reduce((a, b) => a + b, 0);
  return { probabilities: exp.map((x) => x / total), none: noneExp / total };
}

// Rank the shortlist. Returns [probability, candidate index] pairs, best
// first; probabilities exclude the "none" option, so they may sum below 1.
export function rankCandidates(
  w: RankerWeights,
  list: CandidateSignals[],
  terms: number,
) {
  const { rows, query } = featurize(list, terms);
  const { logits, none } = stageLogits(w.stage1, rows, query);
  const { probabilities } = softmax(logits, none);
  return probabilities
    .map((p, i) => [p, i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
}

// A request that spells out a multi-word skill name as a phrase ("write a
// competitor alternatives page", "set up a JSON canvas"), or every word of a
// name with three or more informative words, is naming that
// skill. Authored training prompts deliberately avoid skill names, so the
// fitted weights under-use this signal; honour it explicitly, but only for a
// candidate the ranker already places in its top ten.
export function promoteNamed(
  order: (readonly [number, number])[],
  list: CandidateSignals[],
) {
  let best = -1;
  for (let r = 0; r < Math.min(10, order.length); r++) {
    const c = list[order[r][1]];
    const size = c.nameSize ?? 0;
    if (c.name < 1 || size < 2 || (c.exact !== 2 && size < 3)) continue;
    if (best < 0 || (c.nameSize ?? 0) > (list[order[best][1]].nameSize ?? 0))
      best = r;
  }
  if (best <= 0) return order;
  const out = [...order];
  const [named] = out.splice(best, 1);
  // Keep the probability monotone so thresholds still apply in order.
  out.unshift([Math.max(named[0], out[0][0]), named[1]]);
  return out;
}

function validStage(w: StageWeights | undefined) {
  const finite = (xs: unknown): xs is number[] =>
    Array.isArray(xs) && xs.every((x) => Number.isFinite(x));
  const names = new Set<string>([...candidateFeatures]);
  const qNames = new Set<string>([...queryFeatures]);
  if (!w || typeof w !== "object") return false;
  const n = w.features?.length,
    m = w.query?.length;
  return (
    Array.isArray(w.features) &&
    w.features.every((f) => names.has(f)) &&
    Array.isArray(w.query) &&
    w.query.every((f) => qNames.has(f)) &&
    Number.isInteger(w.hidden) &&
    w.hidden >= 1 &&
    w.hidden <= 64 &&
    finite(w.mean) &&
    w.mean.length === n &&
    finite(w.scale) &&
    w.scale.length === n &&
    w.scale.every((x) => x > 0) &&
    Array.isArray(w.w1) &&
    w.w1.length === w.hidden &&
    w.w1.every((r) => finite(r) && r.length === n) &&
    finite(w.b1) &&
    w.b1.length === w.hidden &&
    finite(w.w2) &&
    w.w2.length === w.hidden &&
    Number.isFinite(w.b2) &&
    finite(w.nullW) &&
    w.nullW.length === m &&
    Number.isFinite(w.nullB) &&
    finite(w.qMean) &&
    w.qMean.length === m &&
    finite(w.qScale) &&
    w.qScale.length === m &&
    w.qScale.every((x) => x > 0)
  );
}

export function parseRanker(raw: string): RankerWeights | undefined {
  try {
    const w = JSON.parse(raw) as RankerWeights;
    if (
      w.version !== 2 ||
      !validStage(w.stage1) ||
      !(w.suppress > 0 && w.suppress < 1) ||
      !(w.answer > 0 && w.answer < 1) ||
      !(w.alternative > 0 && w.alternative < 1)
    )
      return;
    return w;
  } catch {
    return;
  }
}
