import type { SkillRecord } from "./schema";
import type { Models } from "./models";
import { linked, priority } from "./tiers";
import { cosine, options } from "./router";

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
  private count: number;
  constructor(
    skills: SkillRecord[],
    private chunks: ChunkSource,
    private postings = buildPostings(skills, chunks),
  ) {
    this.count = skills.length;
  }

  async rerank(
    q: string,
    query: Float32Array,
    vectors: Float32Array,
    eligible: SkillRecord[],
    model: Models,
  ) {
    const matches = new Uint16Array(this.chunks.length);
    const overlap = new Float32Array(this.chunks.length),
      weights = new Map<string, number>();
    let total = 0;
    for (const term of new Set(options.tokenize(q))) {
      const posting = this.postings.get(term);
      if (!posting) continue;
      const w = Math.log((1 + this.count) / (1 + posting.frequency));
      weights.set(term, w);
      total += w;
      for (const i of posting.chunks) {
        overlap[i] += w;
        if (w > 0) matches[i]++;
      }
    }
    const pool = eligible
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
        const score = 0.35 * header + 0.65 * dense + 0.6 * evidence;
        return { s, score, evidence, passage };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          priority(a.s) - priority(b.s) ||
          a.s.id.localeCompare(b.s.id),
      );
    const result = new Map<string, number>();
    if (!pool.length) return result;
    const lead = pool[0].score - (pool[1]?.score ?? 0);
    const clear =
      lead >= 0.06 &&
      pool[0].evidence >= 0.2 &&
      pool[0].score >= 0.84 &&
      matches[pool[0].passage] >= 2;
    const depth = clear ? 1 : lead >= 0.03 ? 2 : 4;
    let strongestRival = 0;
    for (const { s, score, passage } of pool.slice(0, depth)) {
      const body =
        passage < 0 || linked(s) ? "" : this.chunks.at(passage)!.text;
      const text = passageText(s, body, weights);
      let relevance = await model.rank(q, text);
      if (s !== pool[0].s) strongestRival = Math.max(strongestRival, relevance);
      // If retrieval and a short passage disagree, check the longer opening
      // before deciding. A second view costs less than scoring the full pool.
      if (clear && relevance < 0.5) {
        const opening = this.opening(s).slice(0, 720);
        if (opening !== text)
          relevance = Math.max(relevance, await model.rank(q, opening));
      }
      const prior = Math.max(0, Math.min(1, (score - 0.65) / 0.55));
      const combined = 0.75 * relevance + 0.25 * prior;
      // Reserve a retrieval-only fallback for decisive, multi-term matches.
      const decisive =
        clear &&
        (lead >= 0.1 ||
          relevance >= 0.5 ||
          (lead >= 0.08 && score >= 0.9 && pool[0].evidence >= 0.35));
      result.set(s.id, decisive ? Math.max(0.62, combined) : combined);
    }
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
            return result;
          }
        }
      }
      // A cluster of nearly equal alternatives carries little evidence
      // for a particular skill. Avoid choosing by ID or tiny logit differences.
      if (ordered.length > 1 && ordered[0] - ordered[1] < 0.08) result.clear();
      else if (ordered[0] < 0.65) result.clear();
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
