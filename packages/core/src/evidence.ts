import type { SkillRecord } from "./schema";

// Shared search vocabulary. Apply the same normalization to the query,
// names, descriptions and triggers without changing the signed indexes.
const aliases = new Map(
  Object.entries({
    "pull request": "pr",
    "merge request": "pr",
    "continuous integration": "ci",
    "continuous delivery": "cd",
    "user interface": "ui",
    "front end": "frontend",
    "back end": "backend",
    powerpoint: "pptx",
    postgresql: "postgres",
    javascript: "js",
    typescript: "ts",
    debugging: "debug",
    debugger: "debug",
    testing: "test",
    built: "build",
    building: "build",
    optimize: "optimize",
    optimizing: "optimize",
    optimization: "optimize",
    refactoring: "refactor",
  }),
);
const phrases = new RegExp(
  "\\b(?:" +
    [...aliases.keys()].filter((k) => k.includes(" ")).join("|") +
    ")\\b",
  "g",
);
export function tokens(text: string) {
  const words =
    text
      .toLowerCase()
      .replace(/-/g, " ")
      .replace(/\b(\w+)\.js\b/g, "$1js")
      .replace(phrases, (phrase) => aliases.get(phrase)!)
      .match(/[\p{L}\p{N}+#]+/gu) ?? [];
  return words.map(
    (t) =>
      aliases.get(t) ??
      t
        .replace(/^(.{5,})iz(?:ing|ed|e)$/, "$1")
        .replace(/^(.{3,}[^sju])s$/, "$1"),
  );
}

const filler = new Set(
  "a an the of and or on in to it this that my our for with can how is i you me help please using use from set up new some need want what which why who where when would should could do does did are was were many much there here your their these those by at as into after before through".split(
    " ",
  ),
);
const generic = new Set(
  "make build create develop implement generate write add plan check app project code get give show tell about explain".split(
    " ",
  ),
);
export const informative = (term: string) =>
  !filler.has(term) && !generic.has(term);

// A related term is weaker than a direct title match. In particular, an
// action alone is insufficient to infer the subject of a task.
const concepts = [
  ["bug", "defect", "debug", "troubleshoot", "diagnose"],
  ["container", "docker", "dockerfile"],
  ["schema", "database", "sql"],
  ["ci", "pipeline", "automation"],
  ["refactor", "simplify", "simplifier"],
  ["presentation", "slide", "deck", "pptx"],
  [
    "page",
    "screen",
    "form",
    "website",
    "dashboard",
    "interface",
    "component",
    "ui",
    "frontend",
    "app",
  ],
];
const creation = new Set([
  "make",
  "build",
  "create",
  "develop",
  "implement",
  "generate",
  "design",
]);

// Plain-language vocabulary for the last retrieval pass. Each group
// contributes once, even if a guide repeats its synonyms throughout.
const vocabulary = [
  "phone mobile tablet responsive breakpoint screen layout display viewport",
  "site web website frontend ui page interface",
  "design appearance look style visual",
  "slow slowly latency speed performance optimize tuning faster",
  "app application software program",
  "code change diff patch",
  "check review inspect mistake audit correctness",
  "repo repository codebase",
  "explain understand onboarding orientation",
  "readme documentation document docs",
  "test unit testing",
  "push commit pipeline ci action workflow automated automatically automation",
  "docker container containerize dockerfile",
  "payment checkout billing transaction subscription",
  "add connect integrate integration",
  "bug fault error crash debug fix",
].map((group) => new Set(group.split(" ")));

const software = new Set(
  "app application software code codebase repo repository website site frontend backend ui api database git github gitlab commit patch diff change readme bug page".split(
    " ",
  ),
);

const broad = new Set(
  "app application software program code site website ui page frontend web interface".split(
    " ",
  ),
);
function plainTerms(raw: string[]) {
  const words = new Set(raw);
  if (!raw.some((t) => software.has(t))) return [];
  if (raw.some((t) => creation.has(t))) words.add("design");
  return vocabulary.filter((group) => [...group].some((t) => words.has(t)));
}

export class EvidenceIndex {
  private records;
  private postings = new Map<string, { id: string; title: boolean }[]>();
  private compounds = new Set<string>();
  constructor(skills: SkillRecord[]) {
    this.records = skills.map((s) => {
      const title = new Set(tokens(s.name)),
        body = new Set(tokens(s.description));
      for (const term of new Set([...title, ...body])) {
        let list = this.postings.get(term);
        if (!list) this.postings.set(term, (list = []));
        list.push({ id: s.id, title: title.has(term) });
      }
      for (const t of [...title, ...body])
        if (t.endsWith("js") && t.length > 2) this.compounds.add(t);
      return { s, title, body, triggers: s.triggers.map(tokens) };
    });
  }

  // Independent of body chunks and model logits. Require agreement on
  // several terms and a clear margin over the next eligible description.
  confirms(q: string, leader: string, eligible: SkillRecord[]) {
    const scores = new Map<string, number>();
    let count = 0;
    for (const term of new Set(tokens(q))) {
      const list = this.postings.get(term);
      if (!list || !informative(term)) continue;
      const weight = Math.log(this.records.length / list.length) ** 2;
      if (!weight) continue;
      for (const { id, title } of list) {
        if (id === leader) count++;
        scores.set(id, (scores.get(id) ?? 0) + weight * (title ? 1.5 : 1));
      }
    }
    if (count < 3) return false;
    const best = scores.get(leader)!;
    return eligible.every(
      (s) => s.id === leader || best > 1.3 * (scores.get(s.id) ?? 0),
    );
  }

  search(q: string, allowed: (s: SkillRecord) => boolean) {
    const text = q.replace(/\b(\w+) js\b/g, (pair, t) =>
      this.compounds.has(t + "js") ? t + "js" : pair,
    );
    const raw = tokens(text).filter((t) => !filler.has(t));
    const terms = new Set(raw.filter(informative));
    const related = new Set<string>();
    for (const group of concepts)
      if (group.some((t) => terms.has(t)))
        for (const t of group) related.add(t);
    const creating = raw.some((t) => creation.has(t));
    const qualifiers = [...terms].filter((t) => this.compounds.has(t));
    const hits: { id: string; relevance: number; why: string }[] = [];
    for (const { s, title, body, triggers } of this.records) {
      const direct = [...title].filter((t) => terms.has(t));
      const inferred = [...title].filter(
        (t) => !terms.has(t) && related.has(t),
      );
      const trigger = triggers.find(
        (ts) => ts.length && ts.every((t) => terms.has(t)),
      );
      if (!direct.length && !inferred.length && !trigger) continue;
      if (!trigger && qualifiers.some((t) => !title.has(t) && !body.has(t)))
        continue;
      const details = [...terms].filter((t) => !title.has(t) && body.has(t));
      const action = creating && !terms.has("design") && title.has("design");
      const indirect = inferred.length + Number(action);
      const coverage = (direct.length + indirect * 0.7) / title.size;
      const support = [...related].some((t) => body.has(t) && !title.has(t));
      const qualified =
        inferred.length > 0 && details.some((t) => !related.has(t));
      const evidence =
        direct.length + details.length + Math.min(1, inferred.length);
      if (!trigger && evidence < Math.floor(terms.size * 0.7)) continue;
      if (!trigger && terms.size > 4 && direct.length < 2 && !qualified)
        continue;
      const titleMatch = direct.length === title.size || direct.length >= 2;
      const conceptMatch = indirect >= 2 && coverage >= 0.65;
      // A single shared term cannot identify a specialized guide. Look
      // for a second query term or coverage of at least half the title.
      const corroborated =
        coverage >= 0.32 &&
        (qualified ||
          (direct.length > 0 &&
            (details.length > 0 ||
              inferred.length > 0 ||
              (support && coverage >= 0.5))));
      if (!trigger && !titleMatch && !conceptMatch && !corroborated) continue;
      const relevance = trigger
        ? 1
        : Math.min(
            0.99,
            0.4 +
              0.32 * coverage +
              0.1 * direct.length +
              0.06 * indirect +
              0.1 * Math.min(2, details.length) +
              (qualified ? 0.15 : 0) +
              (support ? 0.04 : 0),
          );
      if (relevance < 0.61 || !allowed(s)) continue;
      hits.push({
        id: s.id,
        relevance,
        why:
          (direct.length || trigger ? "Matches " : "Related to ") +
          (trigger ?? [...direct, ...details, ...inferred])
            .slice(0, 4)
            .join(", ")
            .slice(0, 48),
      });
    }
    const plainFallback = !hits.length && !qualifiers.length;
    if (plainFallback) {
      const groups = plainTerms(raw);
      if (groups.length >= 2)
        for (const { s, title, body } of this.records) {
          if (!allowed(s)) continue;
          const names = [...title].filter(
            (t) => groups.some((g) => g.has(t)) || terms.has(t),
          );
          const specific = names.filter((t) => !broad.has(t));
          if (!specific.length || names.length / title.size < 0.33) continue;
          const covered = groups.filter((g) =>
            [...g].some((t) => title.has(t) || body.has(t)),
          );
          const literal = [...terms].filter((t) => title.has(t) || body.has(t));
          const literalTitle = literal.filter((t) => title.has(t));
          if (covered.length < 2 && !(literal.length && title.size <= 2))
            continue;
          const relevance = Math.min(
            0.97,
            0.33 +
              0.13 * specific.length +
              (0.17 * names.length) / title.size +
              0.055 * covered.length +
              0.04 * Math.min(3, literal.length) +
              0.05 * literalTitle.length +
              (names.length >= 2 ? 0.08 : 0),
          );
          if (relevance >= 0.63)
            hits.push({
              id: s.id,
              relevance,
              why: "Related to " + names.join(", ").slice(0, 48),
            });
        }
    }
    hits.sort((a, b) => b.relevance - a.relevance);
    const matches = hits
      .filter((x) => x.relevance >= hits[0].relevance - 0.025)
      .slice(0, 4);
    return { matches, terms, plainFallback };
  }
}
