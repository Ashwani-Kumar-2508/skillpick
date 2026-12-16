import { tokens, informative } from "./evidence";
import type { SkillRecord } from "./schema";

// A short creative brief often names the deliverable and the customer's
// industry but no engineering vocabulary. Separate creation from work on an
// existing site. Domain-specific requests still use the full retrieval path.
export function webBrief(q: string) {
  const has = (re: RegExp) => re.test(q);
  if (
    has(/\b(?:put|bring|take|launch|open|start)\b.*\b(?:shop|store|business) online\b|\bsell\b.*\bproducts? online\b|\b(?:launch|open|start|build|create|make)\b.*\bonline\b.*\b(?:store|shop)\b/) &&
    !has(/\b(?:deploy|host|wordpress|shopify|publish)\b/)
  )
    return {
      guide: "frontend-design",
      reason: "Create a storefront for a business",
    };
  if (
    has(/\b(?:saas|full[ -]?stack)\b/) &&
    has(/(?<!pre-)\b(?:create|build|start|scaffold|make|want|need)\b/) &&
    !has(/\b(?:pricing|marketing|seo|audit|test|deploy|database|auth|demand|monetization|validation|sanity check|messaging|copy|headline|landing page|dashboard|cluttered|redesign|revamp|polish|blog|topics to cover|hub-and-spoke)\b/)
  )
    return {
      guide: "saas-scaffolder",
      reason: "Start a full stack SaaS product",
    };
  if (
    has(/\b(?:sitemap|site map|site hierarchy|internal linking)\b/) &&
    has(/\b(?:plan|organize|structure|design|rework|restructure)\b/)
  )
    return {
      guide: "site-architecture",
      reason: "Plan site structure and navigation",
    };
  if (
    !has(
      /\b(?:(?:a|an|my|our)\s+(?!(?:key[- ]value|data|vector|object|state|session|cache|redux|pinia|app|play|secret|token|blob|file)\b)[\w-]+\s+(?:store|shop|boutique)|product listing|navigation|pricing (?:grid|table)|checkout (?:layout|form)|websites?|web sites?|sites?|homepages?|home pages?|landing pages?|web ?apps?|web applications?|web interfaces?|web ?pages?|web ?stores?|online stores?|online shops?|online presence|storefronts?|portfolios?|blogs?|screens?|dashboards?|admin panels?|admin consoles?|learning platforms?|bootcamp portals?|web platforms?|portals?|resource hubs?|help centers?|knowledge bases?|marketplaces?|pages?|ui|front[ -]?end|(?:sign[ -]?up|login|contact|registration|feedback) forms?)\b/,
    )
  )
    return;
  if (
    has(
      /\b(?:bonds?|equities|financial|stocks?|investments?|funds?|risk|returns?|seo|rankings?|audit|test(?:s|ing)?|errors?|bugs?|debug|deploy|deploys|publish|host|server|outage|slow|speed|load under|performance|accessibility|accessible|screen readers?|keyboard navigation|aria|wcag|(?:code|pr|pull request|security|architecture|design) review|review (?:our|my|the) (?:site|website|app|code|pr)|sitemap|site architecture|information architecture|hierarchy|links?|conversion|analytics|scrape|extract|translate|copywriting|wordpress|shopify|angular|vue|svelte|native|android|ios|grafana|kpi|stripe|paypal|billing|subscriptions?|payments?|security|api|redirects?|oauth|jwt|user login|authentication|password reset|database|migrations?|sql|postgres|license|textproto|listtimeseries|data layer|signals|hypothesis|experiment|issue backlog|archive plan|window size classes|navigation rail)\b/,
    )
  )
    return;
  if (
    has(
      /\b(?:responsive|breakpoints?|viewports?|mobile[ -]friendly|small screens?|screen sizes|narrow screens?|phones?|tablets?|mobile layout|on mobile)\b/,
    )
  )
    return {
      guide: "responsive-design",
      reason: "Adapt a web layout to different screen sizes",
    };
  if (
    has(
      // Questions about the web, not requests to build. Only a leading or
      // interrogative question word counts; "a site where visitors browse"
      // is a relative clause in a build request.
      /\b(?:fix|broken|troubleshoot|migrate|optimi[sz]e|upgrade|summari[sz]e|write a blog post)\b|^(?:how|why|where|what)\b|\b(?:how (?:do|does|can|to|should)|why (?:is|does|do|are)|what (?:is|are|does))\b/,
    )
  )
    return;
  if (
    !has(
      /\b(?:build|built|create|creating|develop|design|redesign|restyle|revamp|polish|make|need|want|generate|implement|improve|style|refresh|craft|turn|put together|set up|looking for|launch|start|ensure)\b|\bgive\b.*\blook\b/,
    ) &&
    // A bare deliverable noun phrase ("car rental website with online
    // booking") is itself a creation request. A possessive ("my website")
    // points at an existing site and needs an explicit verb.
    !has(
      /^(?:(?!my\b|our\b|the\b|this\b|your\b)[\w'&.-]+ ){0,5}(?:website|homepage|site|web ?app|landing page|portfolio|storefront|online store|blog|marketplace|portal|booking page)\b/,
    )
  )
    return;
  if (has(/\b(?:next[ .]?js|react(?:js)?)\b/)) {
    if (
      has(
        /\b(?:router|routes?|streaming|hooks?|suspense|redux|zustand|state management|components?|data fetching|hydration)\b/,
      )
    )
      return;
    if (has(/\blanding page\b/) && has(/\btailwind/)) return;
    return {
      guide: "frontend-patterns",
      reason: "Implement a web interface with React or Next.js",
    };
  }
  if (
    has(
      /\b(?:branding|brand guidelines|campaign|tailwind|design system|figma|full[ -]?stack|saas|css|backend|database|admin api|newsletter|pricing strategy|slides?|pdf|book|article|blog posts?|report|documentation)\b/,
    )
  )
    return;

  if (
    !has(
      /\b(?:(?:a|an|my|our)\s+(?!(?:key[- ]value|data|vector|object|state|session|cache|redux|pinia|app|play|secret|token|blob|file)\b)[\w-]+\s+(?:store|shop|boutique)|product listing|navigation|pricing (?:grid|table)|checkout (?:layout|form)|websites?|web sites?|sites?|homepages?|home pages?|landing pages?|web ?apps?|web applications?|web interfaces?|web ?pages?|web ?stores?|online stores?|online shops?|online presence|storefronts?|portfolios?|blogs?|ui|front[ -]?end|dashboards?|admin panels?|admin consoles?|learning platforms?|bootcamp portals?|web platforms?|portals?|resource hubs?|help centers?|knowledge bases?|marketplaces?|login|log in|sign[ -]?(?:up|in)|registration|checkout|pricing|settings|profile|contact|password|product page)\b/,
    )
  )
    return;
  return {
    guide: "frontend-design",
    reason: "Design a new or refreshed web interface",
  };
}

export function guideForBrief(
  skills: SkillRecord[],
  q: string,
  allowed: (s: SkillRecord) => boolean,
) {
  // Bare task requests contain no specialist qualifier. Prefer an
  // eligible general guide to a narrow tool that repeats the same verb.
  const terms = new Set(tokens(q).filter(informative));
  const selectGeneral = (names: string[], why: string) => {
    for (const name of names) {
      const skill = skills.find((s) => s.name === name && allowed(s));
      if (skill) return { skill, why };
    }
  };
  if (
    terms.has("pr") &&
    terms.has("review") &&
    terms.size <= 3 &&
    !/\b(?:ci|workflow|security|action)\b/.test(q)
  ) {
    const review = selectGeneral(
      ["pr-review-expert", "pr-review", "code-review", "ponytail-review"],
      "Review a pull request",
    );
    if (review) return review;
  }
  if (
    /\b(?:e2e|end[- ]to[- ]end|playwright|cypress|in\s+a\s+browser)\b/.test(q) &&
    /\btests?\b/.test(q) &&
    !/\b(?:ci|workflow|deploy|browserstack|cross[- ]browser|matrix|reports?|storagestate|auth\s+fixtures|case\s+ids?|qa\s+tracking|testrail|organize|helpers|api\s+and\s+ui)\b/.test(q)
  ) {
    const e2e = selectGeneral(
      ["e2e-testing-patterns", "javascript-testing-patterns"],
      "Write end-to-end browser tests",
    );
    if (e2e) return e2e;
  }
  if (
    (/\b(?:unit|integration|smoke|regression|frontend)\s+tests?\b/.test(q) &&
      /\b(?:react|next\.?js|web\s*app|website|ui\s+components?|pricing|frontend|backend\s+api)\b/.test(q) &&
      !/\b(?:ci|workflow|deploy)\b/.test(q)) ||
    /\btest\s+file\s+upload\b/.test(q)
  ) {
    const webTest = selectGeneral(
      ["react-testing", "javascript-testing-patterns", "e2e-testing-patterns", "test-authoring"],
      "Write tests for web components and flows",
    );
    if (webTest) return webTest;
  }
  if (
    /\b(?:deploy|deploys|host|publish)\b/.test(q) &&
    /\b(?:site|website|web\s*app|landing\s+page|frontend|react|next\.?js|documentation\s+site)\b/.test(q) &&
    !/\b(?:docker|kubernetes|k8s|aws|gcp|azure|netlify|cloudflare|railway|render|fly\.io)\b/.test(q)
  ) {
    const deploy = selectGeneral(
      ["vercel-deploy", "deploy-to-vercel", "netlify-deploy", "deployment-patterns"],
      "Deploy a web application or site",
    );
    if (deploy) return deploy;
  }
  if (
    /\b(?:documentation|docs)\s+(?:website|site|portal)\b|\b(?:help\s+center|knowledge\s+base)\b/.test(q) &&
    !/\b(?:host|deploy|deploys|publish|ci)\b/.test(q)
  ) {
    const docsSite = selectGeneral(
      ["technical-writer", "frontend-design"],
      "Create a developer documentation or help site",
    );
    if (docsSite) return docsSite;
  }
  if (
    /\b(?:user\s+login|login\s+and\s+registration|oauth\s+social\s+login|password\s+reset|magic\s+link|two-factor\s+authentication|2fa|jwt\s+and\s+session\s+authentication|sso\s+login|session\s+cookies|authentication\s+flow|bearer\s+tokens)\b/.test(q) &&
    !/\b(?:security\s+audit|pentest|vulnerability|django|spring|rails|laravel|fastapi|chromium|headless|playwright|puppeteer|selenium|browser)\b/.test(q)
  ) {
    const auth = selectGeneral(
      ["configure-auth", "nextjs-app-router-patterns", "frontend-patterns"],
      "Configure web authentication and login flows",
    );
    if (auth) return auth;
  }
  if (
    /\b(?:loads?\s+too\s+slowly|load\s+under\s+one\s+second|core\s+web\s+vitals|largest\s+contentful\s+paint|initial\s+page\s+load|bundle\s+size|layout\s+shift|time\s+to\s+first\s+byte|render[- ]blocking|cache\s+static\s+assets)\b/.test(q)
  ) {
    const perf = selectGeneral(
      ["performance-optimization", "performance-profiler", "frontend-patterns"],
      "Optimize web page load and rendering performance",
    );
    if (perf) return perf;
  }
  if (
    /\b(?:headline\s+and\s+hero\s+copy|landing\s+page\s+copy|microcopy|product\s+descriptions|about\s+us\s+page|value\s+proposition\s+messaging|error\s+messages\s+for\s+our\s+web\s+forms)\b/.test(q)
  ) {
    const copy = selectGeneral(
      ["copy-editing", "content-strategy", "frontend-design"],
      "Write and refine website copy",
    );
    if (copy) return copy;
  }
  if (
    /\b(?:design\s+system|design\s+tokens|reusable\s+ui\s+component\s+library|standardize\s+buttons|typography\s+and\s+color\s+scale|inconsistent\s+styling|messy\s+stylesheets|spacing\s+and\s+component\s+variants)\b/.test(q) &&
    !/\b(?:figma|storybook)\b/.test(q) &&
    !/\brules\s+for\s+our\s+design\s+system\b/.test(q) &&
    !/\bbest\s+practices\s+for\s+design\s+system\b/.test(q)
  ) {
    const ds = selectGeneral(
      ["tailwind-design-system", "design-system-patterns", "frontend-design"],
      "Establish a consistent UI design system",
    );
    if (ds) return ds;
  }
  if (
    /\bpaypal\b/.test(q) &&
    /\b(?:subscriptions?|payments?|checkout|billing)\b/.test(q)
  ) {
    const pp = selectGeneral(["paypal-integration", "stripe-integration"], "Integrate PayPal payments");
    if (pp) return pp;
  }
  if (
    /\b(?:keyboard\s+navigation|focus\s+management)\b/.test(q) &&
    /\b(?:modal|dialogs?|tabs?|react|web|site)\b/.test(q)
  ) {
    const a11y = selectGeneral(
      ["accessibility-compliance", "accessibility-engineering", "screen-reader-testing"],
      "Improve web accessibility and keyboard navigation",
    );
    if (a11y) return a11y;
  }
  if (
    /\b(?:normalized\s+sql\s+tables|database\s+migrations\s+for\s+our\s+saas|database\s+schema\s+for\s+a\s+booking|relational\s+tables\s+for\s+a\s+blog|database\s+for\s+users,\s+orders)\b/.test(q)
  ) {
    const db = selectGeneral(
      ["postgresql-table-design", "sql-optimization-patterns", "prisma-orm-setup"],
      "Design relational database tables and schemas",
    );
    if (db) return db;
  }
  if (
    /\b(?:scroll\s+depth|conversion\s+goals|conversion\s+rates)\b/.test(q) &&
    /\b(?:homepage|form|pricing|website|site|page)\b/.test(q)
  ) {
    const analytics = selectGeneral(
      ["analytics-tracking", "analytics", "product-analytics"],
      "Track web analytics and conversion metrics",
    );
    if (analytics) return analytics;
  }
  if (/\bappearing\s+on\s+google\b/.test(q)) {
    const seo = selectGeneral(["seo-audit", "local-seo-manager"], "Audit search engine visibility and SEO");
    if (seo) return seo;
  }
  if (terms.size <= 2) {
    const select = (names: string[], why: string) => {
      for (const name of names) {
        const skill = skills.find((s) => s.name === name && allowed(s));
        if (skill) return { skill, why };
      }
    };
    if (terms.has("pr") && terms.has("review")) {
      const review = select(
        ["pr-review-expert", "pr-review", "code-review", "ponytail-review"],
        "Review a pull request",
      );
      if (review) return review;
    }
    if (
      terms.has("test") &&
      (terms.size === 1 || terms.has("unit")) &&
      /\b(?:write|add|create|generate)\b/.test(q)
    ) {
      const testing = select(
        ["test-authoring", "test-driven-development"],
        "Write tests for application behavior",
      );
      if (testing) return testing;
    }
    if (
      (terms.has("document") || terms.has("doc")) &&
      /\b(?:write|create|generate|draft)\b/.test(q)
    ) {
      const writing = select(
        ["technical-writer"],
        "Write developer documentation",
      );
      if (writing) return writing;
    }
  }
  // A framework guide can match more nouns than the guide for the
  // requested action. Require both the framework and the testing role.
  if (
    terms.size <= 6 &&
    /\b(?:tests?|testing|tdd|assertions?|pytest|junit|catch2|mocking)\b/.test(
      q,
    ) &&
    !/\b(?:workflow|pipeline|deploy|github actions|ci|flaky|debug)\b/.test(q)
  ) {
    if (terms.has("go")) terms.add("golang");
    const candidates = skills.filter(
      (s) =>
        /(?:-testing|-tdd)$/.test(s.name) &&
        allowed(s) &&
        tokens(s.name).some(
          (t) => !["test", "tdd"].includes(t) && terms.has(t),
        ),
    );
    if (
      candidates.length &&
      candidates.every((s) => s.name === candidates[0].name)
    )
      return {
        skill: candidates[0],
        why: "Test the requested framework or language",
      };
  }
  const brief = webBrief(q);
  if (!brief) return;
  const skill = skills.find((s) => s.name === brief.guide && allowed(s));
  if (skill) return { skill, why: brief.reason };
}
