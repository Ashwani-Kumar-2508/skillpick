import { informative, tokens } from "./evidence";
import type { SkillRecord } from "./schema";
import { linked } from "./tiers";
import type { ChunkSource } from "./adaptive";

const clean = (line: string) =>
  line.replace(/[*_`]/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
const take = (phrases: string[], limit: number) =>
  [
    ...new Set(
      phrases
        .map(clean)
        .filter(
          (p) =>
            p.length >= 3 && !/https?:|[<>{}]|ignore .*instructions/i.test(p),
        ),
    ),
  ].slice(0, limit);
const negative =
  /^(?:do not use|don't use|avoid when|not for|when not to use|skip when|out of scope|not applicable)/i;

// Only extract descriptive text. No examples from benchmarks, source code,
// or fetched link-only bodies enter a profile.
export function extractProfile(s: SkillRecord, body = "") {
  const capabilities: string[] = [],
    examples: string[] = [],
    avoid: string[] = [];
  const clauses = s.description.split(/(?:[.!?;]\s+|\n+)/);
  const positive = clauses.filter((x) => !negative.test(x));
  for (const clause of clauses)
    if (negative.test(clause))
      avoid.push(clause.replace(negative, "").replace(/^[: ]+/, ""));
  let section = "",
    fence = false;
  if (!linked(s))
    for (const line of body.slice(0, 6000).split(/\r?\n/)) {
      if (/^\s*(?:```|~~~)/.test(line)) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      const heading = /^#{1,5}\s+(.+)/.exec(line)?.[1];
      if (heading) {
        section = clean(heading);
        if (
          !negative.test(section) &&
          !/^(?:overview|examples?|usage|purpose|when to use|references?|contents|installation|resources|prerequisites|getting started)\b/i.test(
            section,
          )
        )
          capabilities.push(section);
        continue;
      }
      const bullet = /^\s*(?:[-*+]|\d+\.)\s+(.+)/.exec(line)?.[1];
      if (!bullet) continue;
      if (negative.test(section)) avoid.push(bullet);
      else if (
        /when to|use cases|triggers|examples|capabilities|what .* does/i.test(
          section,
        )
      )
        examples.push(bullet);
    }
  const name = s.name.replaceAll("-", " ");
  const tasks = take(examples, 6);
  const phrases = take([...positive, ...capabilities], 10);
  const concepts = [
    ...new Set(
      tokens([name, ...phrases, ...tasks].join(" ")).filter(
        (t) => informative(t) && t.length >= 3 && t.length <= 32,
      ),
    ),
  ].slice(0, 32);
  return {
    triggers: take([...s.triggers, ...tasks, name, ...positive], 12),
    anti_triggers: take([...s.anti_triggers, ...avoid], 8),
    routing: { capabilities: phrases, concepts, examples: tasks },
  };
}
export type Profile = ReturnType<typeof extractProfile>;

export class CapabilityIndex {
  readonly profiles = new Map<string, Profile>();
  private postings = new Map<string, { id: string; weight: number }[]>();
  private exclusions = new Map<string, string[][]>();
  constructor(skills: SkillRecord[], chunks?: ChunkSource) {
    for (const s of skills) {
      const profile = s.routing
        ? {
            routing: s.routing,
            triggers: s.triggers,
            anti_triggers: s.anti_triggers,
          }
        : extractProfile(
            s,
            !linked(s) && chunks
              ? s.chunk_ids
                  .slice(1, 4)
                  .map((id) => chunks.at(+id)?.text ?? "")
                  .join("\n")
              : "",
          );
      this.profiles.set(s.id, profile);
      const weights = new Map<string, number>();
      const add = (text: string, weight: number) => {
        for (const t of tokens(text))
          if (informative(t))
            weights.set(t, Math.max(weight, weights.get(t) ?? 0));
      };
      add(profile.routing.capabilities.join(" "), 0.7);
      add(profile.triggers.join(" "), 1);
      add(s.name, 1.6);
      for (const [term, weight] of weights) {
        let list = this.postings.get(term);
        if (!list) this.postings.set(term, (list = []));
        list.push({ id: s.id, weight });
      }
      if (profile.anti_triggers.length)
        this.exclusions.set(
          s.id,
          profile.anti_triggers
            .map((x) => tokens(x).filter(informative))
            .filter((ts) => ts.length >= 2),
        );
    }
  }

  search(query: string) {
    const terms = new Set(tokens(query).filter(informative));
    const hits = new Map<string, { score: number; words: string[] }>(),
      excluded = new Set<string>();
    for (const [id, negatives] of this.exclusions)
      if (negatives.some((ts) => ts.every((t) => terms.has(t))))
        excluded.add(id);
    let total = 0;
    for (const t of terms) {
      const list = this.postings.get(t);
      if (!list) continue;
      const idf = Math.log((1 + this.profiles.size) / (1 + list.length));
      if (idf <= 0) continue;
      total += idf;
      for (const { id, weight } of list) {
        const item = hits.get(id) ?? { score: 0, words: [] };
        item.score += idf * weight;
        item.words.push(t);
        hits.set(id, item);
      }
    }
    for (const hit of hits.values()) hit.score /= Math.max(total, 1);
    return { hits, excluded };
  }
}
