import type { AdaptiveIndex } from "./adaptive";
import { EvidenceIndex } from "./evidence";
import { CapabilityIndex } from "./capabilities";
import { label, visible, priority } from "./tiers";
import MiniSearch from "minisearch";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Agent, SkillRecord } from "./schema";
import type { Models } from "./models";
export const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export function stack(cwd: string) {
  const signals = new Set<string>();
  try {
    for (const name of readdirSync(cwd).slice(0, 2000)) {
      if (
        /^(Dockerfile|go.mod|Gemfile|Cargo.toml|pubspec.yaml|composer.json|pyproject.toml|package.json)$|\.tf$|k8s.*\.ya?ml$/i.test(
          name,
        )
      )
        signals.add(name.toLowerCase());
      if (
        [
          "package.json",
          "composer.json",
          "pyproject.toml",
          "go.mod",
          "Cargo.toml",
          "Gemfile",
          "pubspec.yaml",
        ].includes(name)
      ) {
        try {
          const p = join(cwd, name),
            stat = lstatSync(p);
          if (!stat.isFile() || stat.size > 262144) continue;
          const data = readFileSync(p, "utf8");
          if (name.endsWith(".json")) {
            const j = JSON.parse(data);
            for (const k of Object.keys({
              ...j.dependencies,
              ...j.devDependencies,
              ...j.require,
            }))
              signals.add(k.toLowerCase());
          } else
            for (const m of data.matchAll(
              /^\s*(?:gem\s+)?["']?([\w./-]+)["']?\s*(?:[=:]| v\d|,)/gm,
            ))
              signals.add(m[1].toLowerCase());
        } catch {
          continue;
        }
      }
    }
  } catch {
    return [];
  }
  return [...signals].sort();
}
export function cosine(a: Float32Array, b: Float32Array) {
  let dot = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    x += a[i] ** 2;
    y += b[i] ** 2;
  }
  return dot / Math.sqrt(x * y) || 0;
}
export function rrf(...lists: string[][]) {
  const scores = new Map<string, number>();
  for (const list of lists)
    list
      .slice(0, 50)
      .forEach((id, i) => scores.set(id, (scores.get(id) || 0) + 1 / (61 + i)));
  return [...scores.keys()].sort(
    (a, b) => scores.get(b)! - scores.get(a)! || a.localeCompare(b),
  );
}
export interface Context {
  intents?: string[];
  technologies?: string[];
  task_type?: string;
  agent?: Agent;
  bash?: boolean;
  blocked?: string[];
  pinned?: string[];
  stack?: string[];
  force?: string;
  preferred_by_family?: Record<string, string>;
}
export const options = {
  fields: ["name", "description", "family", "triggers"],
  storeFields: [],
  tokenize: (s: string) =>
    s
      .toLowerCase()
      .split(/[^\p{L}\p{N}+#]+/u)
      .filter(Boolean),
};
export function index(skills: SkillRecord[]) {
  const bm = new MiniSearch(options);
  bm.addAll(skills.map((s) => ({ ...s, triggers: s.triggers.join(" ") })));
  return bm;
}
export type Match = ReturnType<typeof label> & {
  id: string;
  name: string;
  why: string;
  confidence: number;
  order: number;
  has_scripts: boolean;
  light: boolean;
};
type Reply = {
  results: Match[];
  engine: "cache" | "keyword-only" | "hybrid";
  tip?: string;
};

export class Router {
  private byId: Map<string, SkillRecord>;
  private evidence: EvidenceIndex;
  private capabilities: CapabilityIndex;
  private cache = new Map<string, Reply>();
  constructor(
    readonly skills: SkillRecord[],
    private bm = index(skills),
    private model?: Models,
    private vectors = new Float32Array(),
    private excerpt: (s: SkillRecord) => string = () => "",
    private threshold = 0.56,
    private research = () => false,
    private rerankLimit = 20,
    private adaptive?: AdaptiveIndex,
  ) {
    this.byId = new Map(skills.map((s) => [s.id, s]));
    this.evidence = adaptive?.evidence ?? new EvidenceIndex(skills);
    this.capabilities = adaptive?.capabilities ?? new CapabilityIndex(skills);
  }
  async find(task: string, c: Context = {}): Promise<Reply> {
    let q = task.slice(0, 8192).toLowerCase().trim().replace(/\s+/g, " ");
    if (q.length > 512) {
      const { encode, decode } = await import("gpt-tokenizer");
      q = decode(encode(q).slice(0, 512));
    }
    const enabled = this.research(),
      key = sha(JSON.stringify([q, c, enabled])),
      hit = this.cache.get(key);
    if (hit) return { ...hit, engine: "cache" };
    // Preserve the user's task. Optional host hints add retrieval terms
    // and never change compatibility, force or project preferences.
    const hints = [...(c.intents ?? []), ...(c.technologies ?? [])]
      .map((t) => t?.toLowerCase().trim())
      .filter((t): t is string => !!t && !q.includes(t));
    if (!c.force && hints.length)
      q += " " + [...new Set(hints)].join(" ").slice(0, 320);
    const capabilities = this.capabilities.search(q);
    const hybrid = !!this.model && this.vectors.length > 0;
    const terms = new Set(
      options
        .tokenize(q)
        .filter(
          (t) =>
            ![
              "a",
              "in",
              "and",
              "to",
              "the",
              "for",
              "i",
              "my",
              "is",
              "it",
              "can",
              "you",
              "how",
              "with",
              "please",
              "help",
              "on",
              "this",
              "of",
              "an",
            ].includes(t),
        ),
    );
    const adaptive = hybrid && !c.force ? this.adaptive : undefined;
    const compatible = (s: SkillRecord | undefined): s is SkillRecord =>
      !!s &&
      visible(s, enabled) &&
      (c.force === s.id || !capabilities.excluded.has(s.id)) &&
      !c.blocked?.includes(s.id) &&
      (!c.agent || s.compat[c.agent] !== "no");
    const allowed = (s: SkillRecord | undefined): s is SkillRecord =>
      compatible(s) &&
      (c.bash !== false ||
        !(s.requires.bash || s.has_scripts) ||
        !!s.light_version_path);
    const lexical =
      terms.size && !adaptive
        ? this.bm
            .search([...terms].join(" "), {
              boost: { name: 3, description: 2 },
            })
            .sort(
              (a, b) =>
                b.score - a.score ||
                priority(this.byId.get(String(a.id))!) -
                  priority(this.byId.get(String(b.id))!),
            )
            .map((x) => String(x.id))
            .filter((id) => {
              const s = this.byId.get(id);
              return allowed(s);
            })
        : [];
    let dense: string[] = [];
    let ranked: Map<string, number> | undefined;
    if (hybrid && terms.size) {
      const semantic =
        c.task_type && !c.force ? q + " (" + c.task_type.slice(0, 48) + ")" : q;
      const v = await this.model!.embed(semantic);
      if (adaptive)
        ranked = await adaptive.rerank(
          q,
          v,
          this.vectors,
          this.skills.filter(allowed),
          this.model!,
          capabilities,
        );
      else
        dense = this.skills
          .filter(allowed)
          .map((s) => ({
            id: s.id,
            score: Math.max(
              ...s.chunk_ids.map((k) =>
                cosine(v, this.vectors.subarray(+k * 384, +k * 384 + 384)),
              ),
            ),
          }))
          .sort(
            (a, b) =>
              b.score - a.score ||
              priority(this.byId.get(a.id)!) - priority(this.byId.get(b.id)!),
          )
          .map((x) => x.id);
    }
    const evidence =
      !c.force && terms.size ? this.evidence.search(q, allowed) : undefined;
    const matches =
      hybrid && evidence?.plainFallback ? [] : (evidence?.matches ?? []);
    const byCapability = [...capabilities.hits]
      .filter(([id, x]) => allowed(this.byId.get(id)) && x.words.length >= 2)
      .sort((a, b) => b[1].score - a[1].score);
    const [first, second] = byCapability;
    if (
      !c.force &&
      first &&
      first[1].score >= 0.55 &&
      first[1].score >= 1.3 * (second?.[1].score ?? 0) &&
      (first[1].words.length >= 3 || first[1].score > 1.05) &&
      !matches.length
    ) {
      matches.unshift({
        id: first[0],
        relevance: Math.min(0.98, 0.58 + first[1].score * 0.3),
        why: "Matches " + first[1].words.slice(0, 4).join(", ").slice(0, 48),
      });
    }
    const ids = c.force
      ? [c.force]
      : ranked
        ? [...ranked.keys()]
        : rrf(lexical, dense);
    const useMatches = matches.length && !hybrid;
    const candidates = [...new Set(useMatches ? matches.map((x) => x.id) : ids)]
      .map((id) => this.byId.get(id))
      .filter(allowed)
      .slice(0, hybrid ? this.rerankLimit : 20);
    const scored: { s: SkillRecord; score: number; why: string }[] = [];
    function scoreSkill(
      s: SkillRecord,
      relevance: number,
      why: string,
      context: number,
    ) {
      const score = c.force
        ? 1
        : Math.min(
            1,
            (0.7 * relevance +
              0.15 * context +
              0.15 * s.quality.score +
              (c.pinned?.includes(s.id) ||
              c.preferred_by_family?.[s.family] === s.id
                ? 0.1
                : 0)) *
              (/[^\x00-\x7f]/.test(q) ? 0.92 : 1),
          );
      return { s, score, why };
    }
    for (const s of candidates) {
      const words = new Set(
        options.tokenize(
          [s.name, s.description, s.family, ...s.triggers].join(" "),
        ),
      );
      const common = [...terms].filter((t) => words.has(t));
      const context = c.stack?.some((t) => words.has(t)) ? 1 : 0;
      const match = matches.find((x) => x.id === s.id);

      if (
        !hybrid &&
        evidence &&
        !match &&
        (!evidence.terms.size ||
          (terms.size <= 3 && common.length < terms.size) ||
          common.filter((t) => evidence.terms.has(t)).length <
            Math.min(2, evidence.terms.size))
      )
        continue;
      const relevance = hybrid
        ? (ranked?.get(s.id) ??
          (await this.model!.rank(
            q,
            s.name + " " + s.description + " " + this.excerpt(s),
          )))
        : (match?.relevance ??
          Math.min(
            1,
            (common.length / Math.max(1, terms.size)) * 0.65 +
              Math.min(0.35, common.length * 0.175),
          ));
      const why = common.length
        ? "Matches " + common.slice(0, 4).join(", ").slice(0, 48)
        : "Relevant to " +
          s.family.slice(0, 40).split(/\s+/).slice(0, 8).join(" ");
      const item = scoreSkill(
        s,
        relevance,
        useMatches && match ? match.why : why,
        context,
      );
      if (item.score >= this.threshold) scored.push(item);
    }
    // Broad synonyms can recover an empty search, but should never
    // replace a result already supported by the model or catalog.
    if (hybrid && !scored.length && !matches.length && evidence?.plainFallback)
      matches.push(...evidence.matches);
    // Give a corroborated metadata match a chance when the reranker
    // abstained or only found a weak passage. Preserve strong model hits.
    if (hybrid && matches.length && !scored.some((x) => x.score >= 0.65)) {
      const fallback = matches
        .map((m) => {
          const s = this.byId.get(m.id)!;
          const words = new Set(options.tokenize(s.name + " " + s.description));
          return scoreSkill(
            s,
            m.relevance,
            m.why,
            c.stack?.some((t) => words.has(t)) ? 1 : 0,
          );
        })
        .filter((x) => x.score >= this.threshold);
      if (fallback.length) scored.splice(0, scored.length, ...fallback);
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        priority(a.s) - priority(b.s) ||
        a.s.id.localeCompare(b.s.id),
    );
    const picks: typeof scored = [];
    function add(item: (typeof scored)[number]) {
      const { s } = item;
      if (
        picks.length >= 3 ||
        picks.some(
          ({ s: p }) =>
            p.family === s.family ||
            p.conflicts_with.includes(s.id) ||
            s.conflicts_with.includes(p.id),
        ) ||
        scored.some((x) => x.s.supersedes.includes(s.id))
      )
        return;
      picks.push(item);
      for (const id of [...s.next, ...s.pairs_with]) {
        const child = scored.find((x) => x.s.id === id);
        if (child) add(child);
      }
    }
    for (const item of scored) add(item);
    const results = picks.map(({ s, score, why }, i) => ({
      ...label(s),
      id: s.id,
      name: s.name,
      why,
      confidence: +score.toFixed(3),
      order: i + 1,
      has_scripts: s.has_scripts,
      light: c.bash === false && !!s.light_version_path,
    }));
    const needsBash =
      !results.length &&
      !c.force &&
      c.bash === false &&
      this.evidence
        .search(q, compatible)
        .matches.some((m) => !allowed(this.byId.get(m.id)));
    const reply: Reply = {
      results,
      engine: hybrid ? "hybrid" : "keyword-only",
      ...(!results.length
        ? {
            tip: needsBash
              ? "A matching guide requires Bash or scripts, which are unavailable in this session."
              : "no confident match",
          }
        : {}),
    };
    if (this.cache.size >= 128)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, reply);
    return reply;
  }
}
