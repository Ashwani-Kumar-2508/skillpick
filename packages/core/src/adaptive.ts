import type { SkillRecord } from "./schema";
import type { Vocabulary } from "./vocabulary";
import type { IntentModel } from "./intents";
import type { Models } from "./models";
import { linked, priority } from "./tiers";
import { cosine, options } from "./router";
import { EvidenceIndex, informative, tokens } from "./evidence";
import { CapabilityIndex, type CapabilityLookup } from "./capabilities";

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

// The first vector for each skill represents its name and description.
// Local body chunks follow. Linked entries have no local body.
export class AdaptiveIndex {
  readonly evidence: EvidenceIndex;
  readonly capabilities: CapabilityIndex;
  get profiles() {
    return this.capabilities.profiles;
  }
  private count: number;
  private matchesBuf: Uint16Array;
  private overlapBuf: Float32Array;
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
    this.evidence = new EvidenceIndex(skills);
    this.capabilities = new CapabilityIndex(skills, chunks, cached);
  }

  async rerank(
    q: string,
    query: Float32Array,
    vectors: Float32Array,
    eligible: SkillRecord[],
    model: Models,
    capabilities = this.capabilities.search(q),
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
    const pool = eligible
      .filter((s) => !capabilities.excluded.has(s.id))
      .map((s) => {
        let dense = 0,
          header = 0,
          best = 0,
          first = 0,
          passage = -1;
        for (const [j, k] of s.chunk_ids.entries()) {
          const i = Number(k);
          const similarity = cosine(
            query,
            vectors.subarray(i * 384, (i + 1) * 384),
          );
          const lexical = total ? overlap[i] / total : 0;
          if (j === 0) {
            header = similarity;
            first = lexical;
          }
          if (lexical > best) {
            best = lexical;
            passage = i;
          }
          dense = Math.max(dense, similarity);
        }
        const evidence = 0.4 * first + 0.6 * best;
        const hit = capabilities.hits.get(s.id);
        const boost =
          hit && hit.words.length >= 2 ? 0.14 * Math.min(1, hit.score) : 0;
        const intent = this.intents?.similarity(s.id, query) ?? 0;
        const retrieval = 0.35 * header + 0.65 * dense + 0.6 * evidence + boost;
        const support = learned?.get(s.id) ?? 0;
        const score =
          retrieval + Math.max(0, intent - 0.55) * 0.9 + 0.01 * support;
        return {
          s,
          score,
          evidence,
          passage,
          dense,
          intent,
          support,
          consensus: intent + 0.2 * header + 0.6 * dense + 0.01 * support,
          capability: hit?.score ?? 0,
        };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          priority(a.s) - priority(b.s) ||
          a.s.id.localeCompare(b.s.id),
      );
    // Reserve places for candidates that excel at only one signal.
    const shortlist = [
      ...new Set([
        ...pool.slice(0, 24),
        ...[...pool].sort((a, b) => b.capability - a.capability).slice(0, 8),
        ...[...pool].sort((a, b) => b.dense - a.dense).slice(0, 8),
      ]),
    ];
    const result: Map<string, number> & { uncertain?: boolean } = new Map();
    if (!pool.length) return result;
    // No extra calls to the encoder. Compare the request with prior goals
    // as well as the text that explains how to perform them.
    const goals = this.intents
      ? pool
          .filter((x) => x.intent > 0)
          .sort((a, b) => b.consensus - a.consensus)
      : [];
    const [goal, rival] = goals;
    const margin = goal ? goal.consensus - (rival?.consensus ?? 0) : 0;
    // Use agreement between distinct sources. Do not break close ties by
    // catalog order. Translations of the same guide are not rival goals.
    if (goal && learned) {
      const weak = goal.consensus < 1.31 && goal.support < 16;
      const ambiguous =
        rival &&
        goal.s.name !== rival.s.name &&
        goal.s.family !== rival.s.family &&
        (margin < 0.014 || (margin < 0.032 && goal.consensus < 1.5));
      // Distinct high-support alternatives can both serve a detailed
      // request. Very short requests need more context to resolve a tie.
      if (
        ambiguous &&
        !weak &&
        goal.consensus >= 1.5 &&
        goal.support >= 15 &&
        rival.support >= 15 &&
        goal.intent >= 0.76 &&
        rival.intent >= 0.76 &&
        tokens(q).filter(informative).length >= 5
      ) {
        result.set(goal.s.id, 0.82);
        result.set(rival.s.id, 0.76);
        if (result.size === 0) result.uncertain = true;
    return result;
      }
      if (
        (this.vocabulary &&
          pool[0].evidence === 0 &&
          pool[0].support === 0 &&
          pool[0].intent < 0.78) ||
        (weak &&
          pool[0].score < 0.9 &&
          pool[0].intent < 0.68 &&
          pool[0].support < 12 &&
          pool[0].evidence < 0.35) ||
        (ambiguous &&
          goal.consensus < 1.45 &&
          pool[0].dense < 0.64 &&
          goal.support < 10 &&
          pool[0].score < 0.92)
      ) {
        result.uncertain = true;
        return result;
      }
      const words = new Set(tokens(q));
      const named = goals
        .slice(0, 8)
        .filter(({ s, consensus }) => {
          const title = tokens(s.name).filter(informative);
          return (
            goal.consensus - consensus < 0.25 &&
            title.length >= 2 &&
            title.every((t) => words.has(t))
          );
        })
        .sort(
          (a, b) => priority(a.s) - priority(b.s) || b.consensus - a.consensus,
        )[0];
      if (named) {
        result.set(named.s.id, 0.99);
        if (result.size === 0) result.uncertain = true;
    return result;
      }
    }
    const fillAlternatives = () => {
      if (!this.intents || result.size === 0 || result.size >= 3) return;
      const topScore = Math.max(...result.values());
      if (topScore < 0.62) return;
      for (const item of pool.slice(0, 10)) {
        if (result.size >= 3) break;
        if (result.has(item.s.id)) continue;
        if (
          item.score >= pool[0].score - 0.35 &&
          (item.intent >= 0.62 || item.score >= 0.85 || item.support >= 10)
        )
          result.set(item.s.id, Math.min(0.78, Math.max(0.74, topScore - 0.04)));
      }
    };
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
    let strongestRival = 0,
      topRank = 0;
    for (const { s, score, passage } of pool.slice(0, depth)) {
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
      const prior = Math.max(0, Math.min(1, (score - 0.75) / 0.55));
      const combined = this.intents
        ? 0.4 * relevance + 0.6 * prior
        : 0.75 * relevance + 0.25 * prior;
      // Reserve a retrieval-only fallback for decisive, multi-term matches.
      const decisive =
        clear &&
        (relevance >= 0.5 ||
          (relevance >= 0.15 &&
            (lead >= 0.1 ||
              (lead >= 0.08 && score >= 0.9 && pool[0].evidence >= 0.35))));
      result.set(s.id, decisive ? Math.max(0.62, combined) : combined);
    }
    const leaderWins = [...result.values()].every(
      (score) => score <= result.get(pool[0].s.id)!,
    );
    let rejected = false;
    if (!clear) {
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
            result.set(s.id, Math.max(0.62, confidence));
            if (result.size === 0) result.uncertain = true;
    return result;
          }
        }
      }
      // Two strong passages can discuss the same topic for different
      // purposes. Check both full descriptions before discarding a tie.
      if (
        ordered[0] < (this.intents ? 0.64 : 0.65) &&
        !(
          this.intents &&
          ((goal &&
            goal.intent >= 0.7 &&
            goal.dense >= 0.64 &&
            (goal.support >= 8 || goal.evidence >= 0.15 || strongestRival >= 0.3)) ||
            (pool[0].score >= 0.98 &&
              (pool[0].intent >= 0.68 || pool[0].support >= 12) &&
              (pool[0].support >= 6 || pool[0].evidence >= 0.25)))
        )
      ) {
        result.clear();
        rejected = true;
      } else if (
        this.intents &&
        topRank < 0.12 &&
        pool[0].support < 10 &&
        pool[0].evidence < 0.22 &&
        !(pool[0].intent >= 0.72 && pool[0].dense >= 0.65 && pool[0].evidence >= 0.05)
      ) {
        result.clear();
        rejected = true;
      } else if (
        this.intents &&
        topRank < 0.05 &&
        pool[0].evidence < 0.05 &&
        pool[0].support < 14
      ) {
        result.clear();
        rejected = true;
      }
      else if (ordered[0] - ordered[1] < 0.08 && !this.intents) {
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
      result.set(pool[0].s.id, 0.62);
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
    if (this.intents && result.size > 0) {
      const topVal = Math.max(...result.values());
      for (const [id, val] of result)
        if (topVal >= 0.64 || val >= 0.62)
          result.set(id, Math.min(0.98, Math.max(0.73, 0.52 + 0.46 * val)));
    }
    fillAlternatives();
    if (result.size === 0) result.uncertain = true;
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
