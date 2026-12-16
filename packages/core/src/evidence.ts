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
    postgres: "postgres",
    postgresql: "postgres",
    pg: "postgres",
    reactjs: "react",
    db: "database",
    cicd: "ci",
    swagger: "openapi",
    "open api": "openapi",
    "spring boot": "springboot",
    "machine learning": "ml",
    "large language model": "llm",
    "large language models": "llm",
    adrs: "adr",
    opentelemetry: "otel",
    "test driven development": "tdd",
    "monthly recurring revenue": "mrr",
    "customer acquisition cost": "cac",
    "lifetime value": "ltv",
    "on call": "oncall",
    "json ld": "jsonld",
    "c++": "cpp",
    documentation: "document",
    k8s: "kubernetes",
    "node js": "nodejs",
    "next js": "nextjs",
    "vue js": "vuejs",
    queries: "query",
    indexes: "index",
    retries: "retry",
    javascript: "js",
    typescript: "ts",
    "debugging": "debug",
    "debugger": "debug",
    "slowly": "slow",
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
      .replace(/\bversion v?(\d{1,3})\b/g, "v$1")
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
  "a an the of long take between right la es de el las los le les des du une un una con para por sur mon ma mes avec pour mein meine mit für und ein eine meu minha com no na do da we its has have had now each and or on in to it this that my our for with can how is i you me help please using use from set up new some need want what which why who where when would should could do does did are was were many much there here your their these those by at as into after before through".split(
    " ",
  ),
);
const generic = new Set(
  "difference make build create develop implement generate write add plan check app project code get give show tell about explain suggest convert".split(
    " ",
  ),
);
export const isFiller = (term: string) => filler.has(term);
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
  ["authentication", "auth", "login", "signup", "signin", "oauth", "2fa", "mfa", "sso", "password"],
  ["accessibility", "a11y", "wcag", "aria"],
  ["performance", "speed", "fast", "slow", "latency", "optimize"],
  ["copy", "copywriting", "headline", "microcopy", "messaging"],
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
const reviewWords = "check review inspect mistake audit correctness";
const vocabulary = [
  "phone mobile tablet responsive breakpoint screen layout display viewport",
  "site web website frontend ui page interface",
  "design appearance look style visual",
  "slow slowly latency speed performance optimize tuning faster",
  "app application software program",
  "code change diff patch",
  reviewWords,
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
  "app application software code codebase repo repository website site frontend backend ui api database git prisma github gitlab commit patch diff change readme bug page".split(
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
  const reviewing = reviewWords.split(" ").some((w) => words.has(w));
  if (!raw.some((t) => software.has(t) && (t !== "change" || reviewing)))
    return [];
  if (raw.some((t) => creation.has(t))) words.add("design");
  return vocabulary.filter((group) => [...group].some((t) => words.has(t)));
}

// Product names and standard acronyms can identify a domain even
// when users describe the rest of the task in their own words.
const technical = new Set(
  `openapi postgres mysql sqlite redis mongodb dynamodb elasticsearch graphql kafka
   python django flask fastapi asyncio pytest js ts react vuejs angular angularjs ngupgrade nextjs nodejs
   java springboot kotlin jpa hibernate rust tokio golang goroutine cpp swift laravel php ruby
   tailwind vite webpack bazel terraform docker kubernetes helm istio ansible nginx
   prisma github gitlab jenkins azure aws gcp grafana prometheus jaeger otel
   spark dbt sql ml llm rag jsonld adr tdd cqrs slo saas mrr ltv cac unity flutter
   nvda voiceover figma pdf pptx xlsx docx stripe shopify wordpress slack notion readme`.split(
    /\s+/,
  ),
);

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

  hasTechnicalTerm(words: string[]) {
    return words.some((word) => technical.has(word));
  }

  // Keep opt-outs out of both retrieval and agent-provided hints. Block
  // matching titles even if the semantic model independently suggests one.
  exclusions(q: string) {
    const ids = new Set<string>();
    const excluded: string[][] = [];
    const blockWord = (word: string, second?: string) => {
      const pair = second ? tokens(word + " " + second) : [word];
      const phrase = pair.length === 1 ? pair[0] : word;
      const entries = this.postings.get(phrase)?.filter((x) => x.title) ?? [];
      if (!entries.length && !technical.has(phrase)) return false;
      const qualifiers = new Set(
        this.postings
          .get(pair[1])
          ?.filter((x) => x.title)
          .map((x) => x.id),
      );
      const specific = entries.filter((x) => qualifiers.has(x.id));
      if (specific.length) {
        for (const { s, title, body } of this.records)
          if (title.has(word) && (title.has(pair[1]) || body.has(pair[1])))
            ids.add(s.id);
      } else for (const x of entries) ids.add(x.id);
      const both = pair.length === 1 || specific.length > 0;
      excluded.push(both ? pair : [word]);
      return both;
    };
    let text = q
      .replace(
        /\b(?:without|avoid|skip|do not use|don't use|never use|instead of|excluding|no|not)\s+(?:using\s+)?([\w+#.-]+)(?:\s+([\w+#-]+))?/g,
        (match, first: string, second?: string) => {
          const [word] = tokens(first);
          if (!word || !informative(word) || word.length < 2) return match;
          const entries = this.postings.get(word)?.filter((x) => x.title) ?? [];
          if (!entries.length && !technical.has(word)) return match;
          const both = blockWord(word, second);
          return both ? " " : " " + (second ?? "");
        },
      )
      .replace(/\b(?:do not|don't)\s+(deploy|publish|edit|modify|change)\b/g, (m, act: string) => {
        const [word] = tokens(act);
        if (word) blockWord(word);
        return " ";
      })
      .trim();
    if (/\bonly\s+(?:need\s+)?(?:the\s+)?frontend\b|\balready have (?:the )?backend\b/i.test(q)) {
      blockWord("backend");
    }
    if (/\b(?:my )?tests? (?:are|is) already written\b|\bno tests?\b/i.test(q)) {
      blockWord("test");
    }
    text = text.replace(/\s+/g, " ").trim();
    const keep = (hint: string) => {
      const terms = tokens(hint);
      return !excluded.some((group) => group.every((t) => terms.includes(t)));
    };
    return { text, ids, keep };
  }

  // Rank normalized metadata independently of passage length. A rare
  // term in the description can disambiguate a common word in a title.
  distinctive(q: string, allowed: (s: SkillRecord) => boolean) {
    const scores = new Map<
      string,
      {
        score: number;
        words: string[];
        rare: number;
        title: number;
        anchors: number;
      }
    >();
    const terms = [...new Set(tokens(q).filter(informative))];
    // The main search handles framework qualifiers and rejects incidental redirects.
    if (terms.some((t) => this.compounds.has(t))) return;
    let anchored = false;
    for (const t of terms) {
      const list = this.postings.get(t);
      if (!list) continue;
      const weight = Math.log((this.records.length + 1) / (list.length + 1));
      if (weight <= 0) continue;
      const version = /^v\d+$/.test(t);
      const anchor = technical.has(t) || version;
      anchored ||= anchor;
      for (const { id, title } of list) {
        const hit = scores.get(id) ?? {
          score: 0,
          words: [],
          rare: 0,
          title: 0,
          anchors: 0,
        };
        hit.score +=
          weight *
          (title ? 1.6 : 1) *
          (version && title ? 4 : anchor ? 2.2 : 1);
        hit.rare = Math.max(hit.rare, weight);
        hit.title += Number(title);
        hit.anchors += Number(anchor);
        hit.words.push(t);
        scores.set(id, hit);
      }
    }
    const [best, next] = this.records
      .filter(({ s }) => scores.has(s.id) && allowed(s))
      .map(({ s, title }) => {
        const hit = scores.get(s.id)!;
        const coverage = hit.title >= 2 ? hit.title / title.size : 0;
        return {
          id: s.id,
          name: s.name,
          ...hit,
          score: hit.score * (1 + 0.5 * coverage),
        };
      })
      .sort((a, b) => b.score - a.score);
    if (!best || (anchored && !best.anchors)) return;
    const margin = best.score / (next?.score || 1);
    const uniqueTechnology =
      technical.has(best.words[0]) &&
      this.postings.get(best.words[0])?.length === 1 &&
      (best.title || best.words[0].length >= 6);
    if (
      !best.title &&
      best.words.length === 2 &&
      best.rare < Math.log((this.records.length + 1) / 6)
    )
      return;
    if (best.words.length < 2 && !uniqueTechnology) return;
    if (margin < (anchored ? 1.08 : 1.18) && best.name !== next?.name) return;
    if (!anchored && (best.rare < 3 || (!best.title && best.words.length < 3) || (best.rare < 4.5 && best.words.length < 3)))
      return;
    return {
      id: best.id,
      relevance: Math.min(
        0.98,
        0.74 +
          0.04 * best.words.length +
          0.04 * best.title +
          0.08 * best.anchors,
      ),
      why: "Matches " + best.words.slice(0, 4).join(", ").slice(0, 48),
    };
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

const domainVocab = [
  ...technical,
  "website",
  "dashboard",
  "database",
  "optimize",
  "authentication",
  "performance",
  "responsive",
  "javascript",
  "typescript",
  "portfolio",
  "ecommerce",
  "storefront",
  "accessibility",
  "deployment",
  "migration",
  "refactor",
  "testing",
  "security",
  "debugging",
  "error",
  "build",
  "create",
  "design",
  "deploy",
  "review",
  "frontend",
  "backend",
  "fullstack",
  "payments",
  "payment",
  "actions",
  "phone",
  "mobile",
];
const domainSet = new Set(domainVocab);

function edit1(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        if (i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          i++;
          diff++;
        } else diff++;
        if (diff > 1) return false;
      }
    }
    return diff === 1;
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  let i = 0,
    j = 0,
    diff = 0;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] !== longer[j]) {
      if (++diff > 1) return false;
      j++;
    } else {
      i++;
      j++;
    }
  }
  return true;
}

const langBridges: [RegExp, string][] = [
  [/\b(?:banani|banao|banane|bana do)\b/g, "build"],
  [/\b(?:sudharo|behtar|professional bana)\b/g, "improve design"],
  [/\b(?:kaise|karun|karna|chahiye|mujhe|meri|ek|mein|ke liye)\b/g, " "],
  [/\b(?:necesito|quiero|crear|hacer|construir)\b/g, "build"],
  [/\b(?:página web|pagina web|sitio web)\b/g, "website"],
  [/\b(?:tienda online|comercio electrónico)\b/g, "ecommerce storefront"],
  [/\bcon\b(?=\s+(?:stripe|paypal|react|next|vercel|postgres))/g, "with"],
  [/\b(?:base de datos)\b/g, "database"],
  [/\b(?:pruebas|probar)\b/g, "testing"],
  [/\b(?:desplegar|publicar)\b/g, "deploy"],
  [/\b(?:rendimiento|velocidad)\b/g, "performance"],
  [/\b(?:diseño|diseñar)\b/g, "design"],
  [/\b(?:je veux|créer|construire)\b/g, "build"],
  [/\b(?:ajouter)\b/g, "add"],
  [/\b(?:paiements|paiement)\b/g, "payment"],
  [/\b(?:site web|page web)\b/g, "website"],
  [/\b(?:boutique en ligne|e-commerce)\b/g, "ecommerce storefront"],
  [/\b(?:base de données)\b/g, "database"],
  [/\b(?:déployer)\b/g, "deploy"],
  [/\b(?:erstellen|bauen|möchte|entwickeln)\b/g, "build"],
  [/\b(?:webseite|seite|startseite)\b/g, "website"],
  [/\b(?:datenbank|abfragen)\b/g, "database query"],
  [/\b(?:langsame|langsam)\b/g, "slow"],
  [/\b(?:zahlungen|zahlung)\b/g, "payment"],
  [/\b(?:integrieren)\b/g, "integrate"],
  [/\b(?:leistung|geschwindigkeit|optimieren|schneller)\b/g, "performance optimize"],
  [/\b(?:testen|prüfen)\b/g, "testing"],
  [/\b(?:authentifizierung|anmeldung)\b/g, "authentication"],
  [/\b(?:bereitstellen|veröffentlichen)\b/g, "deploy"],
  [/\b(?:onlineshop)\b/g, "ecommerce storefront"],
  [/\b(?:autenticación|iniciar sesión)\b/g, "authentication"],
  [/\b(?:accesibilidad)\b/g, "accessibility"],
  [/\b(?:optimizar|mejorar)\b/g, "optimize"],
  [/\b(?:consultas|consulta)\b/g, "query"],
  [/\b(?:lentas|lenta|lento)\b/g, "slow"],
  [/\b(?:pagos|pago)\b/g, "payment"],
  [/\b(?:integrar)\b/g, "integrate"],
  [/\b(?:autenticação)\b/g, "authentication"],
  [/\b(?:desempenho|velocidade)\b/g, "performance"],
  [/\b(?:implantar|publicar)\b/g, "deploy"],
  [/\b(?:pagamentos|pagamento)\b/g, "payment"],
  [/\b(?:página web)\b/g, "website"],
  [/\b(?:loja online)\b/g, "ecommerce storefront"],
  [/\b(?:banco de dados)\b/g, "database"],
  [/\b(?:preciso|quero|criar|fazer)\b/g, "build"],
  [/वेबसाइट/g, " website "],
  [/डैशबोर्ड/g, " dashboard "],
  [/रिएक्ट/g, " react "],
  [/डेटाबेस/g, " database "],
  [/क्वेरी/g, " query "],
  [/ऑप्टिमाइज़|तेज़/g, " optimize "],
  [/स्ट्राइप|पेमेंट/g, " stripe payment "],
  [/रिस्पॉन्सिव|मोबाइल/g, " responsive mobile "],
  [/बनानी|बनाएं|तैयार|व्यापार/g, " build "],
  [/网站|网页|網站/g, " website "],
  [/电商|网店|商城/g, " ecommerce storefront "],
  [/仪表盘|管理后台/g, " dashboard "],
  [/数据库|資料庫|查询/g, " database query "],
  [/部署|发布/g, " deploy "],
  [/性能|优化/g, " performance optimize "],
  [/测试|单元测试/g, " testing "],
  [/支付|接入/g, " payment "],
  [/构建|创建/g, " build "],
  [/ウェブサイト|ホームページ/g, " website "],
  [/ダッシュボード|管理/g, " dashboard "],
  [/データベース|クエリ/g, " database query "],
  [/最適化/g, " optimize "],
  [/テスト/g, " testing "],
  [/デプロイ/g, " deploy "],
  [/決済|追加/g, " payment "],
  [/作成|構築/g, " build "],
  [/オンラインストア/g, " ecommerce storefront "],
  [/アプリ/g, " app "],
  [/を|に|する/g, " "],
];

export function normalizeQuery(q: string) {
  let out = q;
  for (const [re, rep] of langBridges) out = out.replace(re, rep);
  out = out
    .replace(/\bci\/cd\b/g, "ci cd")
    .replace(/\bui\/ux\b/g, "ui ux")
    .replace(/\bbuld\b/g, "build")
    .replace(/\beror\b/g, "error")
    .replace(/\bpls\b/g, "please");
  out = out.replace(/\b([a-z]{5,18})\b/g, (word) => {
    if (domainSet.has(word) || informative(word) === false) return word;
    if (word.length === 5) {
      const shortTargets = ["vercel", "stripe", "phone", "react", "build"];
      const match = shortTargets.find((v) => edit1(word, v));
      return match ?? word;
    }
    const match = domainVocab.find((v) => v.length >= 5 && edit1(word, v));
    return match ?? word;
  });
  return out.replace(/\s+/g, " ").trim();
}
