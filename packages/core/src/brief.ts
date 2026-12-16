import { tokens, informative } from "./evidence";
import type { SkillRecord } from "./schema";

// A short creative brief often names the deliverable and the customer's
// industry but no engineering vocabulary. Separate creation from work on an
// existing site. Domain-specific requests still use the full retrieval path.
export function webBrief(q: string) {
  const has = (re: RegExp) => re.test(q);
  if (
    has(/\b(?:put|bring|take)\b.*\b(?:shop|store|business) online\b|\bsell\b.*\bproducts? online\b/) &&
    !has(/\b(?:deploy|host|wordpress|shopify|publish)\b/)
  )
    return {
      guide: "frontend-design",
      reason: "Create a storefront for a business",
    };
  if (
    has(/\b(?:saas|full[ -]?stack)\b/) &&
    has(/(?<!pre-)\b(?:create|build|start|scaffold|make|want|need)\b/) &&
    !has(/\b(?:pricing|marketing|seo|audit|test|deploy|database|auth|demand|monetization|validation|sanity check)\b/)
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
      /\b(?:product listing|navigation|pricing grid|checkout layout|websites?|web sites?|sites?|homepages?|home pages?|landing pages?|web ?apps?|web interfaces?|web ?pages?|web ?stores?|online stores?|online shops?|online presence|storefronts?|portfolios?|blogs?|screens?|dashboards?|admin panels?|admin consoles?|learning platforms?|bootcamp portals?|web platforms?|marketplaces?|pages?|ui|front[ -]?end|sign[ -]?up forms?|login forms?)\b/,
    )
  )
    return;
  if (
    has(
      /\b(?:bonds?|equities|financial|stocks?|investments?|funds?|risk|returns?|seo|rankings?|audit|test(?:s|ing)?|errors?|bugs?|debug|deploy|publish|host|server|outage|slow|speed|performance|accessibility|accessible|screen readers?|keyboard navigation|aria|wcag|review|sitemap|architecture|hierarchy|links?|conversion|analytics|scrape|extract|translate|copywriting|wordpress|shopify|angular|vue|svelte|native|android|ios|grafana|kpi|stripe|security|api|redirects?|oauth|jwt|user login|authentication|password reset|database|migrations?|sql|postgres)\b/,
    )
  )
    return;
  if (
    has(
      /\b(?:responsive|breakpoints?|viewport|mobile[ -]friendly|small screens?|screen sizes|phones?|tablets?|mobile layout|on mobile)\b/,
    )
  )
    return {
      guide: "responsive-design",
      reason: "Adapt a web layout to different screen sizes",
    };
  if (
    has(
      /\b(?:fix|broken|troubleshoot|migrate|optimi[sz]e|upgrade|how|why|where|what|summari[sz]e|write a blog post)\b/,
    )
  )
    return;
  if (
    !has(
      /\b(?:build|built|create|creating|develop|design|redesign|restyle|revamp|polish|make|need|want|generate|implement|improve|style|refresh|craft|turn|put together|set up|looking for)\b|\bgive\b.*\blook\b/,
    ) &&
    !has(
      /^(?:a |an )?(?:website|homepage|portfolio site|web app|landing page)\b/,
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
      /\b(?:product listing|navigation|pricing grid|checkout layout|websites?|web sites?|sites?|homepages?|home pages?|landing pages?|web ?apps?|web interfaces?|web ?pages?|web ?stores?|online stores?|online shops?|online presence|storefronts?|portfolios?|blogs?|ui|front[ -]?end|dashboards?|admin panels?|admin consoles?|learning platforms?|bootcamp portals?|web platforms?|marketplaces?|login|log in|sign[ -]?(?:up|in)|registration|checkout|pricing|settings|profile|contact|password|product page)\b/,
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
