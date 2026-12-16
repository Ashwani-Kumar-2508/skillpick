import type { SkillRecord } from "./schema";
import type { Vocabulary } from "./vocabulary";
import type { IntentModel } from "./intents";
import type { Models } from "./models";
import { linked, priority } from "./tiers";
import { options } from "./router";
import { EvidenceIndex, informative, tokens } from "./evidence";
import { CapabilityIndex, type CapabilityLookup } from "./capabilities";
import {
  promoteNamed,
  rankCandidates,
  type CandidateSignals,
  type RankerWeights,
} from "./ranker";

export interface Chunk {
  id: string;
  text: string;
}
export type ChunkSource = Pick<Chunk[], "length" | "at">;
interface Posting {
  chunks: number[];
  lastSkill: number;
  lastChunk: number;
  frequency: number;
}

function cosineAt(a: Float32Array, b: Float32Array, offset: number) {
  let dot = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i],
      bv = b[offset + i];
    dot += av * bv;
    x += av * av;
    y += bv * bv;
  }
  return dot / Math.sqrt(x * y) || 0;
}

// The first vector for each skill represents its name and description.
// Local body chunks follow. Linked entries have no local body.
export class AdaptiveIndex {
  readonly evidence: EvidenceIndex;
  readonly capabilities: CapabilityIndex;
  // Optional learned ranker (dist/ranker.json) and a diagnostic hook that
  // receives every candidate shortlist. Neither changes eligibility.
  ranker?: RankerWeights;
  trace?: (q: string, shortlist: ReturnType<AdaptiveIndex["collect"]>) => void;
  get profiles() {
    return this.capabilities.profiles;
  }
  private count: number;
  private matchesBuf: Uint16Array;
  private overlapBuf: Float32Array;
  private scoreBuf: Float64Array;
  private denseBuf: Float32Array;
  private evidenceBuf: Float32Array;
  private intentBuf: Float32Array;
  private supportBuf: Float32Array;
  private consensusBuf: Float32Array;
  private capBuf: Float32Array;
  private passageBuf: Int32Array;
  private headerBuf: Float32Array;
  private firstBuf: Float32Array;
  private bestBuf: Float32Array;
  private nameBuf: Float32Array;
  private exactBuf: Uint8Array;
  private capWordsBuf: Uint8Array;
  private nameTokens: Map<string, string[]>;
  private namePhrases: Map<string, string>;
  private descTokens: Map<string, Set<string>>;
  constructor(
    skills: SkillRecord[],
    private chunks: ChunkSource,
    private postings: {
      get(
        term: string,
      ): { frequency: number; chunks: Iterable<number> } | undefined;
    } = buildPostings(skills, chunks),
    readonly intents?: IntentModel,
    readonly vocabulary?: Vocabulary,
    cached?: CapabilityLookup,
  ) {
    this.count = skills.length;
    this.matchesBuf = new Uint16Array(chunks.length);
    this.overlapBuf = new Float32Array(chunks.length);
    this.scoreBuf = new Float64Array(skills.length);
    this.denseBuf = new Float32Array(skills.length);
    this.evidenceBuf = new Float32Array(skills.length);
    this.intentBuf = new Float32Array(skills.length);
    this.supportBuf = new Float32Array(skills.length);
    this.consensusBuf = new Float32Array(skills.length);
    this.capBuf = new Float32Array(skills.length);
    this.passageBuf = new Int32Array(skills.length);
    this.headerBuf = new Float32Array(skills.length);
    this.firstBuf = new Float32Array(skills.length);
    this.bestBuf = new Float32Array(skills.length);
    this.nameBuf = new Float32Array(skills.length);
    this.exactBuf = new Uint8Array(skills.length);
    this.capWordsBuf = new Uint8Array(skills.length);
    this.evidence = new EvidenceIndex(skills);
    this.capabilities = new CapabilityIndex(skills, chunks, cached);
    this.nameTokens = new Map(
      skills.map((s) => [s.id, tokens(s.name).filter(informative)]),
    );
    this.namePhrases = new Map(
      skills.map((s) => [
        s.id,
        s.name
          .toLowerCase()
          .replace(/[-_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim(),
      ]),
    );
    this.descTokens = new Map(
      skills.map((s) => [
        s.id,
        new Set(tokens(s.name + " " + s.description).filter(informative)),
      ]),
    );
  }

  // Score every eligible skill with each retrieval signal. Shared by the
  // runtime reranker and by the offline ranker training script.
  private prepare(
    q: string,
    query: Float32Array,
    vectors: Float32Array,
    eligible: SkillRecord[],
    capabilities: ReturnType<CapabilityIndex["search"]>,
  ) {
    const learned = this.vocabulary?.search(q);
    const matches = this.matchesBuf;
    const overlap = this.overlapBuf;
    matches.fill(0);
    overlap.fill(0);
    const weights = new Map<string, number>();
    let total = 0;
    for (const term of new Set(options.tokenize(q))) {
      const posting = this.postings.get(term);
      if (!posting) continue;
      const w = Math.log((1 + this.count) / (1 + posting.frequency));
      weights.set(term, w);
      total += w;
      for (const i of posting.chunks) {
        overlap[i] += w;
        if (w > 0 && informative(term)) matches[i]++;
      }
    }
    const qTokens = new Set(tokens(q).filter(informative));
    const explicitNames = new Set<string>();
    for (const m of q.matchAll(
      /\b(?:on|for|about|handle|tackling)\s+([a-z0-9]{2,24})\b/g,
    )) {
      explicitNames.add(m[1]);
    }
    const active: number[] = [];
    const exactMatched = new Set<string>();
    for (let idx = 0; idx < eligible.length; idx++) {
      const s = eligible[idx];
      if (capabilities.excluded.has(s.id)) continue;
      let dense = 0,
        header = 0,
        best = 0,
        first = 0,
        passage = -1;
      for (let j = 0; j < s.chunk_ids.length; j++) {
        const i = Number(s.chunk_ids[j]);
        const similarity = cosineAt(query, vectors, i * 384);
        const lexical = total ? overlap[i] / total : 0;
        if (j === 0) {
          header = similarity;
          first = lexical;
        }
        if (lexical > best) {
          best = lexical;
          passage = i;
        }
        if (similarity > dense) dense = similarity;
      }
      const evidence = 0.4 * first + 0.6 * best;
      const hit = capabilities.hits.get(s.id);
      const boost =
        hit && hit.words.length >= 2 ? 0.14 * Math.min(1, hit.score) : 0;
      const intent = this.intents?.similarity(s.id, query) ?? 0;
      const retrieval = this.intents
        ? 0.35 * header + 0.8 * dense + 0.5 * evidence + boost
        : 0.35 * header + 0.65 * dense + 0.6 * evidence + boost;
      const support = learned?.get(s.id) ?? 0;
      const nameToks = this.nameTokens.get(s.id) ?? [];
      let nameHits = 0;
      for (let t = 0; t < nameToks.length; t++) {
        if (qTokens.has(nameToks[t])) nameHits++;
      }
      const nameMatch = nameToks.length ? nameHits / nameToks.length : 0;
      const phrase = this.namePhrases.get(s.id) ?? "";
      const multiExact =
        phrase.length >= 6 && phrase.includes(" ") && q.includes(phrase);
      const singleExact =
        !phrase.includes(" ") &&
        explicitNames.has(phrase) &&
        (dense >= 0.54 || intent >= 0.58);
      const exactPhrase = multiExact || singleExact;
      if (exactPhrase) exactMatched.add(s.id);
      const nameBoost = multiExact ? 0.52 : singleExact ? 0.36 : 0;
      const score = this.intents
        ? retrieval +
          Math.max(0, intent - 0.52) * 2.0 +
          0.008 * support +
          0.12 * nameMatch +
          nameBoost -
          0.15
        : retrieval +
          0.01 * support +
          0.1 * nameMatch +
          nameBoost;
      this.scoreBuf[idx] = score;
      this.denseBuf[idx] = dense;
      this.evidenceBuf[idx] = evidence;
      this.intentBuf[idx] = intent;
      this.supportBuf[idx] = support;
      this.consensusBuf[idx] =
        intent + 0.2 * header + 0.6 * dense + 0.01 * support;
      this.capBuf[idx] = hit?.score ?? 0;
      this.passageBuf[idx] = passage;
      this.headerBuf[idx] = header;
      this.firstBuf[idx] = first;
      this.bestBuf[idx] = best;
      this.nameBuf[idx] = nameMatch;
      this.exactBuf[idx] = multiExact ? 2 : singleExact ? 1 : 0;
      this.capWordsBuf[idx] = hit?.words.length ?? 0;
      active.push(idx);
    }
    return { learned, weights, total, active, exactMatched };
  }

  private top(
    active: number[],
    k: number,
    cmp: (a: number, b: number) => number,
  ) {
    const out: number[] = [];
    for (const idx of active) {
      if (out.length < k) {
        out.push(idx);
        if (out.length === k) out.sort(cmp);
      } else if (cmp(idx, out[k - 1]) < 0) {
        out[k - 1] = idx;
        out.sort(cmp);
      }
    }
    if (out.length < k) out.sort(cmp);
    return out;
  }

  // Candidate shortlist with every signal the learned ranker uses. Several
  // independent views feed the pool so one weak signal cannot hide a skill.
  candidates(
    q: string,
    query: Float32Array,
    vectors: Float32Array,
    eligible: SkillRecord[],
    capabilities = this.capabilities.search(q),
  ) {
    const { active } = this.prepare(q, query, vectors, eligible, capabilities);
    return this.collect(q, active, eligible);
  }

  collect(q: string, active: number[], eligible: SkillRecord[]) {
    const by = (buf: ArrayLike<number>) => (a: number, b: number) =>
      buf[b] - buf[a] || a - b;
    const pool = new Set([
      ...this.top(active, 30, by(this.scoreBuf)),
      ...this.top(active, 12, by(this.intentBuf)),
      ...this.top(active, 12, by(this.denseBuf)),
      ...this.top(active, 10, by(this.supportBuf)),
      ...this.top(active, 8, by(this.capBuf)),
    ]);
    const list = [...pool].map((idx) => ({
      s: eligible[idx],
      passage: this.passageBuf[idx],
      signals: {
        score: this.scoreBuf[idx],
        header: this.headerBuf[idx],
        dense: this.denseBuf[idx],
        first: this.firstBuf[idx],
        best: this.bestBuf[idx],
        intent: this.intentBuf[idx],
        support: this.supportBuf[idx],
        capability: this.capBuf[idx],
        capWords: this.capWordsBuf[idx],
        name: this.nameBuf[idx],
        exact: this.exactBuf[idx],
        linked: linked(eligible[idx]),
        nameSize: this.nameTokens.get(eligible[idx].id)?.length ?? 0,
      } as CandidateSignals,
    }));
    return { list, terms: tokens(q).filter(informative).length };
  }

  async rerank(
    q: string,
    query: Float32Array,
    vectors: Float32Array,
    eligible: SkillRecord[],
    model: Models,
    capabilities = this.capabilities.search(q),
  ) {
    const prepared = this.prepare(q, query, vectors, eligible, capabilities);
    // Snapshot the shortlist before any await: the scratch buffers are
    // shared by every search on this index.
    const shortlist =
      this.ranker || this.trace
        ? this.collect(q, prepared.active, eligible)
        : undefined;
    const cascade = await this.cascade(
      q,
      eligible,
      model,
      capabilities,
      prepared,
    );
    if (!shortlist) return cascade;
    // The learned ranker stacks on the rule-based cascade: its picks are
    // model inputs, so the ranker learns when to trust or override them.
    const picks: string[] = [];
    const families = new Set<string>();
    for (const [id] of [...cascade.entries()].sort((a, b) => b[1] - a[1])) {
      const family = shortlist.list.find((x) => x.s.id === id)?.s.family ?? id;
      if (families.has(family) || picks.length >= 3) continue;
      families.add(family);
      picks.push(id);
    }
    for (const c of shortlist.list) {
      const at = picks.indexOf(c.s.id);
      c.signals.cascade = at < 0 ? 0 : 1 / (1 + at);
    }
    this.trace?.(q, shortlist);
    if (this.ranker && this.intents && this.vocabulary)
      return this.fuse(this.ranker, shortlist, cascade, picks);
    return cascade;
  }

  // The original hand-tuned reranker. Still the answer when no learned
  // ranker is installed, and an input to the ranker when one is.
  private async cascade(
    q: string,
    eligible: SkillRecord[],
    model: Models,
    capabilities: ReturnType<CapabilityIndex["search"]>,
    { learned, weights, active, exactMatched }: ReturnType<AdaptiveIndex["prepare"]>,
  ) {
    const matches = this.matchesBuf;
    const cmpScore = (a: number, b: number) =>
      this.scoreBuf[b] - this.scoreBuf[a] ||
      priority(eligible[a]) - priority(eligible[b]) ||
      eligible[a].id.localeCompare(eligible[b].id);
    const topIndices = (k: number, cmp: (a: number, b: number) => number) => {
      const out: number[] = [];
      for (const idx of active) {
        if (out.length < k) {
          out.push(idx);
          if (out.length === k) out.sort(cmp);
        } else if (cmp(idx, out[k - 1]) < 0) {
          out[k - 1] = idx;
          out.sort(cmp);
        }
      }
      if (out.length < k) out.sort(cmp);
      return out;
    };
    const poolIdx = topIndices(24, cmpScore);
    const capIdx = topIndices(8, (a, b) => this.capBuf[b] - this.capBuf[a]);
    const denseIdx = topIndices(
      8,
      (a, b) => this.denseBuf[b] - this.denseBuf[a],
    );
    const goalIdx = this.intents
      ? topIndices(
          8,
          (a, b) => this.consensusBuf[b] - this.consensusBuf[a],
        ).filter((i) => this.intentBuf[i] > 0)
      : [];
    const materialize = (idx: number) => ({
      s: eligible[idx],
      score: this.scoreBuf[idx],
      evidence: this.evidenceBuf[idx],
      passage: this.passageBuf[idx],
      dense: this.denseBuf[idx],
      intent: this.intentBuf[idx],
      support: this.supportBuf[idx],
      consensus: this.consensusBuf[idx],
      capability: this.capBuf[idx],
    });
    const byIdx = new Map<number, ReturnType<typeof materialize>>();
    const getCand = (idx: number) => {
      let c = byIdx.get(idx);
      if (!c) byIdx.set(idx, (c = materialize(idx)));
      return c;
    };
    const pool = poolIdx.map(getCand);
    const shortlist = [
      ...new Set([
        ...pool,
        ...capIdx.map(getCand),
        ...denseIdx.map(getCand),
      ]),
    ];
    const result: Map<string, number> & { uncertain?: boolean } = new Map();
    if (!pool.length) return result;
    // No extra calls to the encoder. Compare the request with prior goals
    // as well as the text that explains how to perform them.
    const goals = goalIdx.map(getCand);
    const [goal, rival] = goals;
    const margin = goal ? goal.consensus - (rival?.consensus ?? 0) : 0;
    const ambiguous = Boolean(
      rival &&
        goal &&
        goal.s.name !== rival.s.name &&
        goal.s.family !== rival.s.family &&
        (margin < 0.014 || (margin < 0.032 && goal.consensus < 1.5)),
    );
    // Use agreement between distinct sources. Do not break close ties by
    // catalog order. Translations of the same guide are not rival goals.
    const fillAlternatives = () => {
      const viable = [...result.values()].filter((v) => v >= 0.64).length;
      if (!this.intents || result.size === 0 || viable >= 3) return;
      const topScore = Math.max(...result.values());
      if (topScore < 0.62) return;
      const seenFamilies = new Set(
        [...result.entries()]
          .filter(([, v]) => v >= 0.64)
          .map(([id]) => pool.find((x) => x.s.id === id)?.s.family)
          .filter(Boolean),
      );
      let rankIdx = viable;
      for (const item of pool.slice(0, 15)) {
        if (viable + (rankIdx - viable) >= 3) break;
        if ((result.get(item.s.id) ?? 0) >= 0.64 || seenFamilies.has(item.s.family)) continue;
        if (
          item.score >= pool[0].score - 0.45 &&
          (item.intent >= 0.58 ||
            item.score >= 0.8 ||
            item.support >= 6 ||
            item.dense >= 0.62)
        ) {
          const altScore = Math.min(
            0.82 - 0.03 * Math.max(0, rankIdx - 1),
            topScore - 0.01 * rankIdx,
          );
          if (altScore >= 0.65) {
            result.set(item.s.id, altScore);
            seenFamilies.add(item.s.family);
            rankIdx++;
          }
        }
      }
    };
    if (goal && learned) {
      const weak = goal.consensus < 1.31 && goal.support < 16;
      // Distinct high-support alternatives can both serve a detailed
      // request. Very short requests need more context to resolve a tie.
      if (
        ambiguous &&
        !weak &&
        (pool[0].s === goal.s || pool[0].s === rival.s) &&
        pool[0].score - (pool[1]?.score ?? 0) < 0.05 &&
        goal.consensus >= 1.5 &&
        goal.support >= 15 &&
        rival.support >= 15 &&
        goal.intent >= 0.76 &&
        rival.intent >= 0.76 &&
        tokens(q).filter(informative).length >= 5
      ) {
        result.set(goal.s.id, 0.82);
        result.set(rival.s.id, 0.76);
        fillAlternatives();
        if (result.size === 0) result.uncertain = true;
        return result;
      }
      if (
        !exactMatched.has(pool[0].s.id) &&
        ((weak &&
          pool[0].score < 0.9 &&
          pool[0].intent < 0.68 &&
          pool[0].support < 12 &&
          pool[0].evidence < 0.35) ||
        (ambiguous &&
          goal.consensus < 1.45 &&
          pool[0].dense < 0.64 &&
          goal.support < 10 &&
          pool[0].score < 0.92))
      ) {
        result.uncertain = true;
        return result;
      }
      const words = new Set(tokens(q));
      const named = goals
        .slice(0, 8)
        .filter(({ s, score, consensus }) => {
          const allWords = tokens(s.name);
          const title = allWords.filter(informative);
          return (
            goal.consensus - consensus < 0.25 &&
            ((title.length >= 2 &&
              title.length === allWords.length &&
              title.every((t) => words.has(t)) &&
              pool[0].score - score < 0.08) ||
              (title.length === 1 &&
                title[0].length >= 5 &&
                words.has(title[0]) &&
                consensus >= 1.15 &&
                pool[0].score - score < 0.12))
          );
        })
        .sort(
          (a, b) => priority(a.s) - priority(b.s) || b.consensus - a.consensus,
        )[0];
      if (named && (named.s === pool[0].s || named.score >= pool[0].score - 0.04)) {
        result.set(named.s.id, 0.99);
        fillAlternatives();
        if (result.size === 0) result.uncertain = true;
        return result;
      }
    }
    if (
      goal &&
      goal.intent >= 0.77 &&
      margin >= 0.05 &&
      goal.s === pool[0].s &&
      (!this.vocabulary || goal.dense >= 0.65) &&
      (goal.support >= 12 || goal.evidence >= 0.25 || !this.vocabulary)
    ) {
      result.set(goal.s.id, Math.min(0.99, goal.intent + margin));
      fillAlternatives();
      return result;
    }
    const lead = pool[0].score - (pool[1]?.score ?? 0);
    const clear =
      lead >= 0.06 &&
      pool[0].evidence >= 0.2 &&
      pool[0].score >= 0.84 &&
      matches[pool[0].passage] >= 2;
    // Retain the single-call fast path. Widen ambiguous, supported
    // searches in stages so a weak initial shortlist is recoverable.
    const depth = clear ? 1 : lead >= 0.03 ? 2 : 3;
    const rankPool = clear
      ? pool.slice(0, 1)
      : this.intents
        ? pool
            .filter(
              (x, idx, arr) =>
                arr.findIndex((y) => y.s.family === x.s.family) === idx,
            )
            .slice(0, 5)
        : pool.slice(0, depth);
    let strongestRival = 0,
      topRank = 0;
    for (const { s, score, passage } of rankPool) {
      const body =
        passage < 0 || linked(s) ? "" : this.chunks.at(passage)!.text;
      const text = passageText(s, body, weights);
      let relevance = await model.rank(q, text);
      topRank = Math.max(topRank, relevance);
      if (s !== pool[0].s) strongestRival = Math.max(strongestRival, relevance);
      // If retrieval and a short passage disagree, check the longer opening
      // before deciding. A second view costs less than scoring the full pool.
      if (clear && relevance < 0.5) {
        const opening = this.opening(s).slice(0, 720);
        if (opening !== text)
          relevance = Math.max(relevance, await model.rank(q, opening));
      }
      const prior = this.intents
        ? score <= 1.5
          ? Math.max(0, (score - 0.85) / 0.72)
          : 0.9027 + 0.095 * Math.tanh((score - 1.5) / 0.8)
        : Math.max(0, Math.min(1, (score - 0.75) / 0.55));
      const combined = this.intents
        ? 0.02 * relevance + 0.98 * prior
        : 0.75 * relevance + 0.25 * prior;
      // Reserve a retrieval-only fallback for decisive, multi-term matches.
      const decisive =
        (clear &&
          (relevance >= 0.5 ||
            (relevance >= 0.15 &&
              (lead >= 0.1 ||
                (lead >= 0.08 && score >= 0.9 && pool[0].evidence >= 0.35))))) ||
        exactMatched.has(s.id);
      result.set(s.id, decisive ? Math.max(0.68, combined) : combined);
    }
    const leaderWins = [...result.values()].every(
      (score) => score <= result.get(pool[0].s.id)!,
    );
    let rejected = false;
    if (
      this.intents &&
      !exactMatched.has(pool[0].s.id) &&
      topRank < 0.08 &&
      ((pool[0].intent < 0.74 &&
        pool[0].support < 8 &&
        pool[0].evidence < 0.22) ||
        (topRank < 0.08 &&
          pool[0].intent < 0.74 &&
          pool[0].dense < 0.66 &&
          pool[0].evidence < 0.35 &&
          (pool[0].support < 10.5 || pool[0].intent < 0.65)))
    ) {
      result.clear();
      rejected = true;
    }
    if (!clear && !rejected) {
      const ordered = [...result.values()].sort((a, b) => b - a);
      const { s, passage, evidence, score } = pool[0];
      // Only revisit weak results. Never break a high-confidence tie
      // by giving a single candidate more context.
      if (
        ordered[0] < 0.65 &&
        strongestRival < 0.5 &&
        evidence >= 0.2 &&
        matches[passage] >= 2 &&
        score >= 0.8
      ) {
        const opening = this.opening(s);
        const short = passageText(
          s,
          linked(s) ? "" : this.chunks.at(passage)!.text,
          weights,
        );
        if (opening !== short) {
          const confidence = await model.rank(q, opening);
          if (confidence >= 0.5 && confidence >= ordered[0] + 0.08) {
            result.clear();
            result.set(s.id, Math.max(0.68, confidence));
            if (result.size === 0) result.uncertain = true;
    return result;
          }
        }
      }
      // Two strong passages can discuss the same topic for different
      // purposes. Check both full descriptions before discarding a tie.
      if (
        (!this.intents && ordered[0] < 0.65) ||
        (this.intents &&
          !exactMatched.has(pool[0].s.id) &&
          ordered[0] < 0.54 &&
          pool[0].intent < 0.66 &&
          pool[0].dense < 0.63 &&
          pool[0].support < 8)
      ) {
        result.clear();
        rejected = true;
      } else if (
        this.intents &&
        !exactMatched.has(pool[0].s.id) &&
        topRank < 0.1 &&
        ((pool[0].intent < 0.66 &&
          pool[0].dense < 0.63 &&
          pool[0].support < 8 &&
          pool[0].evidence < 0.2) ||
          (this.vocabulary &&
            pool[0].evidence === 0 &&
            pool[0].support === 0 &&
            topRank < 0.05 &&
            pool[0].intent < 0.74) ||
          (ambiguous &&
            margin < 0.014 &&
            goal.support === 0 &&
            goal.consensus < 1.45))
      ) {
        result.clear();
        rejected = true;
      } else if (ordered[0] - ordered[1] < 0.08 && !this.intents) {
        const tied = pool
          .slice(0, depth)
          .filter(({ s }) => ordered[0] - result.get(s.id)! < 0.08);
        if (!this.intents) result.clear();
        if (tied.length === 2) {
          const scores: { id: string; score: number }[] = [];
          for (const { s } of tied)
            scores.push({
              id: s.id,
              score: await model.rank(q, s.name + " " + s.description),
            });
          scores.sort((a, b) => b.score - a.score);
          if (
            scores[0].id === pool[0].s.id &&
            scores[0].score >= 0.9 &&
            scores[0].score - scores[1].score >= 0.08
          ) {
            result.clear();
            result.set(scores[0].id, scores[0].score);
          }
        }
      }
    }
    if (
      result.size === 0 &&
      leaderWins &&
      lead >= 0.03 &&
      (pool[0].intent >= 0.74 || pool[0].support >= 14) &&
      (pool[0].support >= 8 || pool[0].evidence >= 0.25) &&
      this.evidence.confirms(q, pool[0].s.id, eligible)
    )
      result.set(pool[0].s.id, 0.68);
    if (
      !result.size &&
      !clear &&
      strongestRival < 0.5 &&
      shortlist.length >= 8 &&
      options.tokenize(q).filter(informative).length >= 2
    ) {
      const rest = shortlist
        .slice(depth)
        .sort(
          (a, b) =>
            b.score + 0.25 * b.capability - (a.score + 0.25 * a.capability),
        );
      const alternatives: { id: string; rank: number }[] = [];
      for (const { s } of rest.slice(0, this.intents ? 2 : 8 - depth)) {
        if (
          (capabilities.hits.get(s.id)?.words.length ?? 0) < 2 &&
          !s.description.toLowerCase().includes(q)
        )
          continue;
        const rank = await model.rank(
          q,
          (s.name + " " + s.description).slice(0, 240),
        );
        alternatives.push({ id: s.id, rank });
      }
      alternatives.sort((a, b) => b.rank - a.rank);
      const best = alternatives[0];
      if (
        best &&
        best.rank >= 0.9 &&
        best.rank - (alternatives[1]?.rank ?? 0) >= 0.08
      )
        result.set(best.id, best.rank);
    }
    if (
      !rejected &&
      goal &&
      (goal.s === pool[0].s || !result.has(pool[0].s.id)) &&
      goal.dense >= 0.64 &&
      !(strongestRival > 0 && strongestRival < 0.15 && goal.support < 16 && goal.evidence < 0.35) &&
      (goal.intent >= 0.74 || (goal.support >= 15 && goal.dense >= 0.65)) &&
      (goal.support > 10 ||
        goal.evidence >= 0.15 ||
        (goal.intent >= 0.8 && (goal.support >= 5 || goal.evidence >= 0.12)) ||
        (margin > 0.055 && (goal.support >= 5 || goal.evidence >= 0.15)))
    ) {
      // Preserve supported close alternatives, but do not guess when
      // several weak candidates tie.
      const supported = goal.s === pool[0].s || result.has(goal.s.id);
      if (
        margin >= 0.018 ||
        (supported && goal.intent >= 0.75) ||
        goal.support >= 15
      ) {
        const relevance = Math.min(
          0.98,
          goal.intent + margin + (supported ? 0.06 : 0),
        );
        result.set(goal.s.id, Math.max(result.get(goal.s.id) ?? 0, relevance));
        if (
          rival &&
          margin < 0.085 &&
          rival.intent >= 0.72 &&
          rival.support >= 10 &&
          !result.has(rival.s.id)
        )
          result.set(rival.s.id, 0.65);
      }
    }
    const highConf =
      pool[0].intent >= 0.75 ||
      pool[0].dense >= 0.69 ||
      pool[0].consensus >= 1.35 ||
      topRank >= 0.35;
    if (this.intents && result.size > 0 && !rejected) {
      const topVal = Math.max(...result.values());
      if (topVal >= 0.62 || highConf || (pool[0].support >= 10.5 && pool[0].intent >= 0.65)) {
        for (const [id, val] of result) {
          if (val >= 0.58 || (highConf && val >= topVal - 0.12) || (pool[0].support >= 10.5 && pool[0].intent >= 0.65 && val >= topVal - 0.12))
            result.set(
              id,
              Math.min(
                0.98,
                Math.max(val === topVal ? 0.85 : 0.76, 0.58 + 0.4 * val),
              ),
            );
        }
      }
    }
    fillAlternatives();
    if (result.size === 0) result.uncertain = true;
    return result;
  }
  // Cascade-first fusion, chosen on validation data (see
  // docs/PRODUCTION_READINESS.md): keep the cascade's first pick, which is
  // already precise on named and keyword requests; let the ranker veto
  // answers to requests no skill fits, fill the remaining slots with
  // complementary picks. It never answers when the cascade abstains.
  private fuse(
    w: RankerWeights,
    { list, terms: termCount }: ReturnType<AdaptiveIndex["collect"]>,
    cascade: Map<string, number> & { uncertain?: boolean },
    picks: string[],
  ) {
    const result: Map<string, number> & {
      uncertain?: boolean;
      learned?: boolean;
    } = new Map();
    const signals = list.map((x) => x.signals);
    const order = list.length
      ? promoteNamed(rankCandidates(w, signals, termCount), signals)
      : [];
    const top = order[0]?.[0] ?? 0;
    if (top < w.suppress) {
      // Confident that no skill applies: block every fallback too.
      result.learned = true;
      result.uncertain = true;
      return result;
    }
    const families = new Set<string>();
    let ceiling = 0.99;
    // Only a cascade pick the router would display counts as an answer
    // (router score 0.86 * relevance + quality >= 0.56 needs ~0.64).
    if (picks.length && cascade.get(picks[0])! >= 0.64) {
      const id = picks[0];
      const value = cascade.get(id)!;
      result.set(id, value);
      families.add(list.find((x) => x.s.id === id)?.s.family ?? id);
      ceiling = value;
    } else {
      // The ranker never answers alone: on validation that added ~0.5
      // points of recall but answered lexically tempting unrelated
      // requests ("a name for my pet rabbit"). Keep the cascade's own path.
      return cascade;
    }
    // A cascade alternative whose name the request spells out ("best
    // practices for configure") stays: the ranker was trained without name
    // features, so it cannot see why that skill was kept.
    for (const id of picks.slice(1)) {
      const hit = list.find((x) => x.s.id === id);
      if (!hit?.signals.exact || families.has(hit.s.family)) continue;
      families.add(hit.s.family);
      result.set(id, Math.min(cascade.get(id)!, ceiling - 0.01 * result.size));
    }
    for (const [p, i] of order) {
      if (result.size >= 3 || (result.size && p < w.alternative)) break;
      const { s } = list[i];
      if (families.has(s.family)) continue;
      families.add(s.family);
      result.set(s.id, Math.min(0.68 + 0.31 * p, ceiling - 0.01 * result.size));
    }
    // Slots the ranker leaves empty keep the cascade's own alternatives, so
    // fusion never offers fewer choices than the cascade did. Only reached
    // once a first pick exists, so it cannot answer an unrelated request.
    for (const id of picks.slice(1)) {
      if (result.size >= 3) break;
      const hit = list.find((x) => x.s.id === id);
      const family = hit?.s.family ?? id;
      if (result.has(id) || families.has(family)) continue;
      families.add(family);
      result.set(id, Math.min(cascade.get(id)!, ceiling - 0.01 * result.size));
    }
    return result;
  }

  private opening(s: SkillRecord) {
    return (
      s.name +
      " " +
      s.description +
      " " +
      (linked(s) || !s.chunk_ids[1]
        ? ""
        : (this.chunks.at(Number(s.chunk_ids[1]))?.text ?? ""))
    )
      .trim()
      .slice(0, 760);
  }
}

function passageText(
  s: SkillRecord,
  body: string,
  weights: Map<string, number>,
) {
  const title = s.name + " " + s.description;
  if (!body || body === title) return title.slice(0, 340);
  let best = "",
    score = -1;
  for (let i = 0; i < body.length; i += 120) {
    const window = body.slice(i, i + 210);
    let value = 0;
    for (const word of new Set(options.tokenize(window)))
      value += weights.get(word) ?? 0;
    if (value > score) {
      score = value;
      best = window;
    }
  }
  return title.slice(0, 130) + " " + best;
}

export function buildPostings(skills: SkillRecord[], chunks: ChunkSource) {
  const postings = new Map<string, Posting>();
  const seen = new Set<number>();
  for (const [i, s] of skills.entries()) {
    for (const [j, k] of s.chunk_ids.entries()) {
      const n = Number(k),
        chunk = Number.isSafeInteger(n) && n >= 0 ? chunks.at(n) : undefined;
      if (
        !chunk ||
        chunk.id !== s.id ||
        typeof chunk.text !== "string" ||
        seen.has(n)
      )
        throw Error("Invalid chunk ownership");
      seen.add(n);
      const text =
        j === 0 ? s.name + " " + s.description : linked(s) ? "" : chunk.text;
      // Same token boundaries as the router, without allocating a Set per chunk.
      const lower = text.toLowerCase();
      const tokens = /[^\x00-\x7f]/.test(lower)
        ? lower.match(/[\p{L}\p{N}+#]+/gu)
        : lower.match(/[a-z0-9+#]+/g);
      for (const term of tokens ?? []) {
        let entry = postings.get(term);
        if (!entry) {
          entry = { chunks: [], lastChunk: -1, lastSkill: -1, frequency: 0 };
          postings.set(term, entry);
        }
        if (entry.lastChunk === n) continue;
        entry.lastChunk = n;
        entry.chunks.push(n);
        if (entry.lastSkill !== i) {
          entry.frequency++;
          entry.lastSkill = i;
        }
      }
    }
  }
  if (seen.size !== chunks.length) throw Error("Invalid chunk count");
  return postings;
}
