import { describe, it, expect } from "vitest";
import { Router } from "../packages/core/src/router";
import { normalizeQuery } from "../packages/core/src/evidence";
import { fixtures } from "./fixtures/catalog";

const skills = [
  {
    ...fixtures[0],
    id: "wshobson/agents/frontend-design",
    name: "frontend-design",
    family: "frontend-design",
    description: "Design modern responsive websites, storefronts, portfolios, and web UI",
    triggers: ["build a website", "create a landing page", "make my app look professional"],
  },
  {
    ...fixtures[1],
    id: "wshobson/agents/frontend-patterns",
    name: "frontend-patterns",
    family: "frontend-patterns",
    description: "React and Next.js frontend component and state architecture",
    triggers: ["react dashboard", "nextjs app"],
  },
  {
    ...fixtures[2],
    id: "wshobson/agents/postgresql-table-design",
    name: "postgresql-table-design",
    family: "postgresql-table-design",
    description: "PostgreSQL database schema, tables, indexes, and SQL optimization",
    triggers: ["postgres schema", "optimize database"],
  },
  {
    ...fixtures[3],
    id: "wshobson/agents/mongodb-patterns",
    name: "mongodb-patterns",
    family: "mongodb-patterns",
    description: "MongoDB document schema and query patterns",
    triggers: ["mongodb database"],
  },
  {
    ...fixtures[4],
    id: "wshobson/agents/stripe-integration",
    name: "stripe-integration",
    family: "stripe-integration",
    description: "Accept Stripe checkout payments and subscriptions",
    triggers: ["stripe payments", "payment integration"],
  },
  {
    ...fixtures[5],
    id: "wshobson/agents/vercel-deploy",
    name: "vercel-deploy",
    family: "vercel-deploy",
    description: "Deploy web applications to Vercel",
    triggers: ["deploy to vercel"],
  },
  {
    ...fixtures[6],
    id: "wshobson/agents/typescript-strict",
    name: "typescript-strict",
    family: "typescript-strict",
    description: "Convert JavaScript to TypeScript with strict type safety",
    triggers: ["convert js to ts", "typescript migration"],
  },
  {
    ...fixtures[7],
    id: "wshobson/agents/vuejs-patterns",
    name: "vuejs-patterns",
    family: "vuejs-patterns",
    description: "Build and migrate applications to Vue.js",
    triggers: ["migrate to vue", "vuejs app"],
  },
  {
    ...fixtures[8],
    id: "wshobson/agents/accessibility-compliance",
    name: "accessibility-compliance",
    family: "accessibility-compliance",
    description: "Audit and improve web accessibility and WCAG compliance",
    triggers: ["improve accessibility", "wcag audit"],
  },
  {
    ...fixtures[9],
    id: "wshobson/agents/test-authoring",
    name: "test-authoring",
    family: "test-authoring",
    description: "Write unit and integration tests for applications",
    triggers: ["write tests", "add unit tests"],
  },
  {
    ...fixtures[10],
    id: "wshobson/agents/debugging-strategies",
    name: "debugging-strategies",
    family: "debugging-strategies",
    description: "Debug JavaScript errors, stack traces, and application faults",
    triggers: ["fix javascript error", "debug error"],
  },
];

describe("Natural-language edge cases & robustness", () => {
  const router = new Router(skills);

  it("handles typos and informal language via general edit-distance normalization", async () => {
    expect(normalizeQuery("buld me a webiste")).toContain("build");
    expect(normalizeQuery("buld me a webiste")).toContain("website");
    expect(normalizeQuery("optmize my databse")).toContain("optimize");
    expect(normalizeQuery("optmize my databse")).toContain("database");

    expect((await router.find("buld me a webiste")).results[0]?.name).toBe(
      "frontend-design",
    );
    expect((await router.find("make a reactjs dasboard")).results[0]?.name).toBe(
      "frontend-patterns",
    );
    expect((await router.find("fix my javscript eror")).results[0]?.name).toBe(
      "debugging-strategies",
    );
  });

  it("expands abbreviations and technical aliases", async () => {
    expect((await router.find("optimize pg db")).results[0]?.name).toBe(
      "postgresql-table-design",
    );
    expect(normalizeQuery("ci/cd pipeline for k8s")).toContain("ci cd");
  });

  it("respects negations, exclusions, and existing project context", async () => {
    const noReact = await router.find("Build a website without React");
    expect(noReact.results.some((r) => r.name === "frontend-patterns")).toBe(false);

    const noMongo = await router.find("Use PostgreSQL, not MongoDB");
    expect(noMongo.results[0]?.name).toBe("postgresql-table-design");
    expect(noMongo.results.some((r) => r.name === "mongodb-patterns")).toBe(false);

    const noDeploy = await router.find(
      "Build a website and do not deploy anything",
    );
    expect(noDeploy.results.some((r) => r.name === "vercel-deploy")).toBe(false);
  });

  it("understands source -> destination in migration prompts", async () => {
    const reactToVue = await router.find("Migrate my React application to Vue");
    expect(reactToVue.results[0]?.name).toBe("vuejs-patterns");

    const jsToTs = await router.find("Convert JavaScript to TypeScript");
    expect(jsToTs.results[0]?.name).toBe("typescript-strict");
  });

  it("flags conflicting requirements gracefully", async () => {
    const c1 = await router.find("Build a static website with a server-side database");
    expect(c1.results).toEqual([]);
    expect(c1.tip).toMatch(/conflict/i);

    const c2 = await router.find("Use React and do not use React");
    expect(c2.results).toEqual([]);
    expect(c2.tip).toMatch(/conflict/i);
  });

  it("preserves trailing requirements in long prompts", async () => {
    const longSpec =
      "Background context about our legacy system architecture and deployment history. ".repeat(
        40,
      ) + " At the end of the day, we need to accept Stripe payments.";
    const res = await router.find(longSpec);
    expect(res.results[0]?.name).toBe("stripe-integration");
  });

  it("bridges multilingual and Hinglish queries offline", async () => {
    expect(normalizeQuery("Mujhe ek ecommerce website banani hai")).toContain(
      "build",
    );
    expect((await router.find("Necesito una página web para mi negocio")).results[0]?.name).toBe(
      "frontend-design",
    );
    expect((await router.find("Je veux créer une boutique en ligne")).results[0]?.name).toBe(
      "frontend-design",
    );
  });

  it("decomposes multi-intent prompts without duplicate families", async () => {
    const multi = await router.find(
      "Build a responsive ecommerce website with Stripe payments and deploy it to Vercel",
    );
    const names = multi.results.map((r) => r.name);
    expect(names).toContain("frontend-design");
    expect(names).toContain("stripe-integration");
    expect(names).toContain("vercel-deploy");
    expect(new Set(names).size).toBe(names.length);
  });

  it("handles invalid and adversarial inputs without crashing", async () => {
    for (const bad of [
      "",
      "   \t\n  ",
      "🚀🔥💯",
      "!!!???...",
      "hello",
      "thank you",
      "what is the capital of France?",
    ]) {
      const r = await router.find(bad);
      expect(Array.isArray(r.results)).toBe(true);
      expect(r.results).toEqual([]);
    }
    const weird = await router.find(undefined as unknown as string);
    expect(weird.results).toEqual([]);
  });
});
