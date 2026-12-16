import { guideForBrief } from "./brief";
import type { AdaptiveIndex } from "./adaptive";
import { EvidenceIndex, informative, normalizeQuery } from "./evidence";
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

// Remove assistant invocations and unambiguous response-format requests.
// Only drop trailing preferences after a separate task. "Write a summary"
// by itself, or "summarize this report", is still a real search.
function searchText(text: string) {
  return text
    .replace(
      /^(?:hey [\w-]+,?\s+)?(?:please )?(?:use skillpick to |\/skills\s+)/,
      "",
    )
    .replace(
      /^(?:my |our |the )?(?:task|goal|request)(?: today)? is (?:to )?/,
      "",
    )
    .replace(
      /^(?:please )?(?:walk|guide|take) me through (?:this|it)(?: step by step)?:\s+/,
      "",
    )
    .replace(/,?\s+(?:thanks(?: for your help)?|thank you)[!.]*$/, "")
    .replace(
      /(?:[.,?!:;\u2014\u2013]|\s+and|\s+please,?)\s*(?:please )?(?:keep (?:it|this|the answer) (?:simple|brief|short|concise)|(?:outline|explain|describe) (?:the|your) (?:approach|reasoning|steps)(?: first)?|(?:give|send|provide)(?: me)? a (?:short|brief|concise) (?:summary|recap))[.!]*$/,
      "",
    )
    .trim();
}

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
    readonly adaptive?: AdaptiveIndex,
  ) {
    this.byId = new Map(skills.map((s) => [s.id, s]));
    this.evidence = adaptive?.evidence ?? new EvidenceIndex(skills);
    this.capabilities = adaptive?.capabilities ?? new CapabilityIndex(skills);
  }
  async find(task: string, c: Context = {}): Promise<Reply> {
    let q = String(task ?? "")
      .slice(0, 16384)
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
    q = searchText(q);
    if (q.length > 512) {
      const cleaned = q
        .replace(/\b0x[0-9a-f]{6,}\b/g, " ")
        .replace(/\b[0-9a-f]{24,}\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const words = cleaned.split(/\s+/);
      q =
        words.length > 460
          ? new Set(words.slice(0, 200)).size >= 15
            ? [...words.slice(0, 200), ...words.slice(-260)].join(" ")
            : words.slice(0, 460).join(" ")
          : cleaned;
    }
    const enabled = this.research(),
      key = sha(JSON.stringify([q, c, enabled])),
      hit = this.cache.get(key);
    if (hit) return { ...hit, engine: "cache" };
    if (!c.force) {
      const conflict =
        (/\bstatic (?:site|website)\b/.test(q) &&
          /\bserver[- ]side database\b/.test(q)) ||
        (/\bcompletely offline\b/.test(q) && /\bhosted api\b/.test(q)) ||
        /\buse (\w+)\b.*\b(?:do not|don't|without) (?:use |using )?\1\b/.test(q);
      if (conflict) {
        const reply: Reply = {
          results: [],
          engine: this.model && this.vectors.length > 0 ? "hybrid" : "keyword-only",
          tip: "Conflicting requirements detected; please clarify which constraint takes priority.",
        };
        this.cache.set(key, reply);
        return reply;
      }
      q = normalizeQuery(q);
      q = q.replace(
        /\b(?:migrate|convert|move)\s+(?:my\s+|from\s+)?[\w.+-]+(?:\s+app(?:lication)?)?\s+to\s+([\w.+-]+)/g,
        "migrate to $1",
      );
    }
    const excluded = this.evidence.exclusions(c.force ? "" : q);
    if (!c.force && excluded.text !== q) {
      q = excluded.text;
      c = {
        ...c,
        intents: c.intents?.filter(excluded.keep),
        technologies: c.technologies?.filter(excluded.keep),
      };
    }
    const parts = q
      .split(
        /\s*(?:;|,\s*then\b|\b(?:and then|then also|and also)\b|,\s*(?=(?:and\s+)?(?:build(?! (?:system|tool|time|pipeline|output|artifact))|create|deploy|write|configure|add|test(?! (?:suite|results?|cases?|coverage|data|plan|report|files?|runs?|outputs?))|audit|review|optimize|automate|set up|fix|improve|integrate|migrate|convert|design(?! (?:specification|system|token|pattern|doc|guideline|review))|style|secure|monitor|containerize|make|implement|document|generate|refactor|profile|analyze|instrument|trace|measure|track|publish|establish|standardize|speed up)\b)|\band\s+(?=(?:build(?! (?:system|tool|time|pipeline|output|artifact))|create|deploy|write|configure|add|test(?! (?:suite|results?|cases?|coverage|data|plan|report|files?|runs?|outputs?))|audit|review|optimize|automate|set up|fix|improve|integrate|migrate|convert|design(?! (?:specification|system|token|pattern|doc|guideline|review))|style|secure|monitor|containerize|make|implement|document|generate|refactor|profile|analyze|instrument|trace|measure|track|establish|standardize|speed up)\b))\s*/,
      )
      .filter(Boolean);
    // A web brief can list integrations as nouns rather than extra verbs.
    let webIntegrationSplit = false;
    if (
      !c.force &&
      /\b(?:build|create|make|design|develop|need|want)\b/.test(
        parts[0] ?? "",
      ) &&
      /\b(?:website|site|storefront|online store|online shop|web app|landing page|ecommerce|saas)\b/.test(
        parts[0],
      )
    ) {
      const [primary, ...integrations] = parts[0].split(
        /(?:, | with | and | including | plus )(?=(?:stripe|paypal|payments?|billing|vercel|deploy(?:ment)?|google analytics|analytics|seo(?: audit)?|postgres(?:ql)?|database|auth(?:entication)?|login|oauth|accessibility|wcag|testing|tests|responsive|mobile)\b)/,
      );
      if (integrations.length) webIntegrationSplit = true;
      parts.splice(0, 1, primary, ...integrations);
    }
    const intents = [
      ...new Set(c.intents?.map((t) => t.trim().toLowerCase()).filter(Boolean)),
    ];
    const goals = c.force
      ? [q]
      : parts.length > 1
        ? parts
        : intents.length > 1
          ? intents.map((t) => q + " " + t)
          : [q];
    const context = { ...c, blocked: [...(c.blocked ?? []), ...excluded.ids] };
    let reply: Reply;
    if (goals.length === 1) reply = await this.search(q, context, enabled);
    else {
      for (const id of this.capabilities.search(q).excluded)
        context.blocked.push(id);
      const replies: Reply[] = [];
      for (const goal of goals.slice(0, 5))
        replies.push(
          await this.search(goal, { ...context, intents: undefined }, enabled),
        );
      const full = parts.length > 1 ? await this.search(q, context, enabled) : undefined;
      const results: Match[] = [];
      const canAdd = (x: Match) => {
        const s = this.byId.get(x.id)!;
        return results.every((y) => {
          const prior = this.byId.get(y.id)!;
          return (
            prior.family !== s.family &&
            !prior.conflicts_with.includes(s.id) &&
            !s.conflicts_with.includes(prior.id) &&
            !prior.supersedes.includes(s.id) &&
            !s.supersedes.includes(prior.id)
          );
        });
      };
      const maxPartConf = Math.max(
        0,
        ...replies.map((r) => r.results[0]?.confidence ?? 0),
      );
      const answeredParts = replies.filter((r) => r.results.length > 0).length;
      if (
        !webIntegrationSplit &&
        full?.results[0] &&
        ((parts.length === 2 && full.results[0].confidence >= maxPartConf - 0.08) ||
          (parts.length >= 3 && answeredParts < 3 && full.results[0].confidence >= maxPartConf - 0.02))
      ) {
        results.push({ ...full.results[0], order: 1 });
      }
      for (const part of replies) {
        if (results.length >= 3) break;
        const choice = part.results.find((x) => canAdd(x));
        if (choice) {
          const choiceSkill = this.byId.get(choice.id)!;
          const fullSameFam =
            parts.length >= 3 &&
            full?.results[0] &&
            this.byId.get(full.results[0].id)?.family === choiceSkill.family &&
            full.results[0].confidence > choice.confidence &&
            canAdd(full.results[0])
              ? full.results[0]
              : undefined;
          results.push({
            ...(fullSameFam ?? choice),
            order: results.length + 1,
          });
        }
      }
      if (results.length < 3 && full) {
        for (const x of full.results) {
          if (results.length >= 3) break;
          if (canAdd(x)) results.push({ ...x, order: results.length + 1 });
        }
      }
      reply = results.length
        ? { results, engine: replies[0].engine }
        : await this.search(q, context, enabled);
    }
    if (this.cache.size >= 128)
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, reply);
    return reply;
  }

  private async search(
    q: string,
    c: Context,
    enabled: boolean,
  ): Promise<Reply> {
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
    const brief = !c.force && guideForBrief(this.skills, q, allowed);
    const lexical =
      terms.size && !adaptive && !brief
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
    let ranked: Awaited<ReturnType<AdaptiveIndex["rerank"]>> | undefined;
    if (hybrid && terms.size && !brief) {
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
    // The learned ranker already weighs lexical, capability and name
    // evidence. Heuristic fallbacks must not override its abstention.
    const learned = !!(ranked && "learned" in ranked && ranked.learned);
    const evidence =
      !c.force && !brief && terms.size
        ? this.evidence.search(q, allowed)
        : undefined;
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
    const distinctive =
      !c.force && !brief && terms.size
        ? this.evidence.distinctive(q, allowed)
        : undefined;
    if (distinctive && !matches.some((m) => m.relevance === 1))
      matches.splice(0, matches.length, distinctive);
    if (
      ranked?.uncertain &&
      (evidence?.terms.size ?? 0) > 2 &&
      !distinctive &&
      !matches.some((x) => x.relevance === 1) &&
      (!evidence?.plainFallback || !evidence.matches.length)
    )
      matches.length = 0;
    if (brief)
      matches.splice(0, matches.length, {
        id: brief.skill.id,
        why: brief.why,
        relevance: 0.96,
      });
    const ids = c.force
      ? [c.force]
      : ranked
        ? [...ranked.keys()]
        : rrf(lexical, dense);
    const useMatches = matches.length && (!hybrid || !!brief);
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
            ((hybrid ? 0.86 : 0.8) * relevance +
              0.12 * context +
              (hybrid ? 0.02 : 0.08) * s.quality.score +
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
          (common.filter(informative).length < 3 &&
            !this.evidence.hasTechnicalTerm(common) &&
            !common.some((t) => options.tokenize(s.name).includes(t)) &&
            common.length < terms.size) ||
          common.filter((t) => evidence.terms.has(t)).length <
            Math.min(2, evidence.terms.size))
      )
        continue;
      const relevance =
        hybrid && !brief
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
      if (
        !c.force &&
        !match &&
        item.score < 0.62 &&
        common.length &&
        !common.some(informative)
      )
        continue;
      if (item.score >= this.threshold) scored.push(item);
    }
    // Broad synonyms can recover an empty search, but should never
    // replace a result already supported by the model or catalog.
    if (
      hybrid &&
      !learned &&
      !scored.length &&
      !matches.length &&
      evidence?.plainFallback
    )
      matches.push(...evidence.matches);
    // Give a corroborated metadata match a chance when the reranker
    // abstained or only found a weak passage. Preserve strong model hits.
    if (
      hybrid &&
      !learned &&
      matches.length &&
      !scored.some((x) => x.score >= 0.6)
    ) {
      const fallback = matches
        .filter((m) => !ranked?.has(m.id) || ranked.get(m.id)! >= 0.55)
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
    if (
      hybrid &&
      !learned &&
      !ranked?.size &&
      distinctive &&
      matches[0] === distinctive &&
      (!ranked?.has(distinctive.id) || ranked.get(distinctive.id)! >= 0.55)
    ) {
      const s = this.byId.get(distinctive.id)!;
      const item = scoreSkill(s, distinctive.relevance, distinctive.why, 0);
      const existing = scored.find((x) => x.s.id === distinctive.id);
      if (existing) existing.score = Math.max(existing.score, item.score);
      else if (item.score >= this.threshold) scored.push(item);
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
    return reply;
  }
}
