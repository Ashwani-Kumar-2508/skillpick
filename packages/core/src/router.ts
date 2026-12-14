import type { AdaptiveIndex } from "./adaptive";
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
              "on",
              "this",
              "of",
              "an",
            ].includes(t),
        ),
    );
    const hybrid = !!this.model && this.vectors.length > 0;
    const adaptive = hybrid && !c.force ? this.adaptive : undefined;
    const allowed = (s: SkillRecord | undefined): s is SkillRecord =>
      !!s &&
      visible(s, enabled) &&
      !c.blocked?.includes(s.id) &&
      (!c.agent || s.compat[c.agent] !== "no") &&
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
              return s && visible(s, enabled);
            })
        : [];
    let dense: string[] = [];
    let ranked: Map<string, number> | undefined;
    if (hybrid && terms.size) {
      const v = await this.model!.embed(q);
      if (adaptive)
        ranked = await adaptive.rerank(
          q,
          v,
          this.vectors,
          this.skills.filter(allowed),
          this.model!,
        );
      else
        dense = this.skills
          .filter((s) => visible(s, enabled))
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
    const ids = c.force
      ? [c.force]
      : ranked
        ? [...ranked.keys()]
        : rrf(lexical, dense);
    const candidates = ids
      .map((id) => this.byId.get(id))
      .filter(allowed)
      .slice(0, hybrid ? this.rerankLimit : 20);
    const scored: { s: SkillRecord; score: number; why: string }[] = [];
    for (const s of candidates) {
      const words = new Set(
        options.tokenize(
          [s.name, s.description, s.family, ...s.triggers].join(" "),
        ),
      );
      const common = [...terms].filter((t) => words.has(t));
      const context = c.stack?.some((t) => words.has(t)) ? 1 : 0;
      const relevance = hybrid
        ? (ranked?.get(s.id) ??
          (await this.model!.rank(
            q,
            s.name + " " + s.description + " " + this.excerpt(s),
          )))
        : Math.min(
            1,
            (common.length / Math.max(1, terms.size)) * 0.65 +
              Math.min(0.35, common.length * 0.175),
          );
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
      if (score >= this.threshold)
        scored.push({
          s,
          score,
          why: common.length
            ? "Matches " + common.slice(0, 4).join(", ").slice(0, 48)
            : "Relevant to " +
              s.family.slice(0, 40).split(/\s+/).slice(0, 8).join(" "),
        });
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
    const reply: Reply = {
      results,
      engine: hybrid ? "hybrid" : "keyword-only",
      ...(!results.length ? { tip: "no confident match" } : {}),
    };
    if (this.cache.size >= 128)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, reply);
    return reply;
  }
}
