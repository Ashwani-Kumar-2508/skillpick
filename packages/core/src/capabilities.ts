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
  const fallbackExamples: string[] = [];
  if (!linked(s))
    for (const line of body.slice(0, 8000).split(/\r?\n/)) {
      if (/^\s*(?:```|~~~)/.test(line)) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      const heading = line.match(/^#{1,5}\s+(.+)/)?.[1];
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
      const bullet = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)/)?.[1];
      if (bullet) {
        if (negative.test(section) || negative.test(bullet))
          avoid.push(bullet.replace(negative, "").replace(/^[: ]+/, ""));
        else if (
          /when to|use cases|triggers|examples|capabilities|what .* does|workflow|checklist|rules|patterns|guidelines/i.test(
            section,
          )
        )
          examples.push(bullet);
        else if (bullet.length >= 12 && bullet.length <= 140)
          fallbackExamples.push(bullet);
        continue;
      }
      const negMatch = line.match(
        /\b(?:do not use|don't use|avoid using|not for|not intended for|skip when|out of scope)\b[: ]+([^.;!\n]+)/i,
      );
      if (negMatch?.[1]) avoid.push(negMatch[1]);
    }
  const name = s.name.replaceAll("-", " ");
  // Also retain task descriptions buried after the first sentence of a
  // long metadata field. Never treat a negative clause as a positive example.
  for (const clause of positive) {
    const task = clause.match(
      /^(?:use (?:this skill )?(?:when|for)|triggers?|examples?|ideal for|helps? (?:you )?(?:to|with))[: ]+(.+)/i,
    )?.[1];
    if (task) examples.push(task);
  }
  if (!examples.length && fallbackExamples.length)
    examples.push(...fallbackExamples.slice(0, 4));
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

export type CachedCapabilities = {
  terms: [string, number[][]][];
  exclusions: [number, string[][]][];
};
export type CapabilityLookup = {
  hash: (term: string) => string;
  exclusions: CachedCapabilities["exclusions"];
  find: (key: string) => { id: string; weight: number }[] | undefined;
};
export class CapabilityIndex {
  private rows?: Map<string, Profile>;
  get profiles(): Map<string, Profile> {
    return (this.rows ??= new CapabilityIndex(
      this.skills,
      this.chunks,
    ).profiles);
  }
  pack(hash: (term: string) => string): CachedCapabilities {
    const indexes = new Map(this.skills.map((s, i) => [s.id, i]));
    return {
      terms: Array.from(this.postings, ([term, list]) => [
        hash(term),
        list.map((x) => [indexes.get(x.id)!, x.weight]),
      ]),
      exclusions: Array.from(this.exclusions, ([id, groups]) => [
        indexes.get(id)!,
        groups.map((group) => group.map(hash)),
      ]),
    };
  }
  private hash = (term: string) => term;
  private postings = new Map<string, { id: string; weight: number }[]>();
  private exclusions = new Map<string, string[][]>();
  constructor(
    private skills: SkillRecord[],
    private chunks?: ChunkSource,
    private cached?: CapabilityLookup,
  ) {
    if (cached) {
      this.hash = cached.hash;
      for (const [i, groups] of cached.exclusions)
        this.exclusions.set(skills[i].id, groups);
      return;
    }
    this.rows = new Map();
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
      this.rows.set(s.id, profile);
      const weights = new Map<string, number>();
      const add = (text: string, weight: number) => {
        for (const t of tokens(text))
          if (informative(t))
            weights.set(t, Math.max(weight, weights.get(t) ?? 0));
      };
      add(profile.routing.capabilities.join(" "), 0.7);
      add(profile.routing.examples.join(" "), 1.1);
      add(profile.routing.concepts.join(" "), 0.6);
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
    const keys = new Map([...terms].map((t) => [this.hash(t), t]));
    const hits = new Map<string, { score: number; words: string[] }>(),
      excluded = new Set<string>();
    for (const [id, negatives] of this.exclusions)
      if (negatives.some((ts) => ts.every((t) => keys.has(t))))
        excluded.add(id);
    let total = 0;
    for (const [k, t] of keys) {
      const list = this.cached ? this.cached.find(k) : this.postings.get(k);
      if (!list) continue;
      const idf = Math.log((1 + this.skills.length) / (1 + list.length));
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
