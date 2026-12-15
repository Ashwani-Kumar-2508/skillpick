import { it, expect } from "vitest";
import fc from "fast-check";
import { agents } from "../packages/core/src/schema";
import { Router, rrf, cosine, stack } from "../packages/core/src/router";
import { fixtures as f } from "./fixtures/catalog";
it("deterministic and cached", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 0, max: 29 }), async (n) => {
      const r = new Router(f),
        q = "keyword" + n;
      expect((await r.find(q)).results[0].id).toBe(f[n].id);
      expect((await r.find(q.toUpperCase())).engine).toBe("cache");
      expect(await r.find(q, { stack: [] })).toEqual(
        await new Router(f).find(q, { stack: [] }),
      );
    }),
    { numRuns: 20 },
  );
});
it("filters and chains", async () => {
  const a = { ...f[0], next: [f[2].id] },
    b = { ...f[1], family: a.family },
    d = { ...f[3], conflicts_with: [a.id] };
  const r = new Router([a, b, f[2], d]);
  expect((await r.find("fixture")).results.map((x) => x.id)).toEqual([
    a.id,
    f[2].id,
  ]);
  expect(
    (await r.find("fixture", { blocked: [f[2].id], pinned: [a.id, d.id] }))
      .results,
  ).toHaveLength(1);
  for (const c of [{ force: "missing" }, { blocked: [a.id] }])
    expect((await r.find("keyword0", c)).results).toEqual([]);
  const restricted = new Router([
    { ...a, compat: { ...a.compat, codex: "no" }, has_scripts: true },
  ]);
  for (const c of [{ bash: false }, { agent: "codex" as const, force: a.id }])
    expect((await restricted.find("fixture", c)).results).toEqual([]);
});
it("limits, negatives and fusion", async () => {
  const r = new Router(f);
  for (const q of ["", "zzz", "你好", "a ".repeat(9000)])
    expect((await r.find(q)).results).toEqual([]);
  expect(rrf(["a", "b"], ["b"])).toEqual(["b", "a"]);
  expect(cosine(Float32Array.of(2), Float32Array.of(4))).toBe(1);
  expect(stack("bad\0")).toEqual([]);
  expect(stack(".")).toContain("minisearch");
  const v = new Float32Array(384).fill(1);
  const hybrid = new Router(
    [f[0]],
    undefined,
    { embed: async () => v, rank: async () => 1, close: async () => {} },
    v,
  );
  expect((await hybrid.find("keyword0")).engine).toBe("hybrid");
});

const uiSkills = [
  {
    ...f[0],
    name: "frontend-design",
    description: "Visual design when building new UI",
  },
  {
    ...f[1],
    name: "frontend-patterns",
    description:
      "Frontend development patterns for React and Next.js components",
  },
  {
    ...f[2],
    name: "project-artifact",
    description: "Build a status page showing when the last login was recorded",
  },
  {
    ...f[3],
    name: "landing-page-generator",
    description: "Build a marketing page using Next.js",
  },
];
it.each([
  ["built a login page", 0],
  ["build a login page", 0],
  ["Create a sign-in form", 0],
  ["build a login page using next js", 1],
  ["Build a login page with Next.js", 1],
  ["Create a signup screen in NextJS", 1],
] as const)(
  "routes Antigravity UI requests with keyword search: %s",
  async (task, expected) => {
    const router = new Router(uiSkills);
    const { results } = await router.find(task, {
      agent: "antigravity",
      bash: false,
    });
    expect(results.map((x) => x.id)).toEqual([uiSkills[expected].id]);
  },
);

it("leaves login troubleshooting and explicit overrides alone", async () => {
  const router = new Router([
    ...uiSkills,
    { ...f[4], name: "debug-login", description: "Debug login page errors" },
  ]);
  expect((await router.find("debug login page errors")).results[0]?.id).toBe(
    f[4].id,
  );
  expect(
    (await router.find("build a login page", { force: f[3].id })).results[0]
      ?.id,
  ).toBe(f[3].id);
  expect(
    (
      await router.find("build a login page", { blocked: [f[0].id] })
    ).results.some((x) => x.id === f[0].id),
  ).toBe(false);
});

it("keeps dedicated component and Next.js guides eligible without models", async () => {
  const router = new Router([
    { ...f[0], name: "login-page", description: "Login page" },
    {
      ...f[1],
      name: "nextjs-app-router",
      description: "Building Next.js applications",
    },
  ]);
  expect((await router.find("Build a login page")).results[0]?.id).toBe(
    f[0].id,
  );
  expect(
    (await router.find("Build a login page in Next.js")).results[0]?.id,
  ).toBe(f[1].id);
});

it("ignores incidental login redirects and unrelated framework tooling", async () => {
  const router = new Router([
    {
      ...f[0],
      name: "vercel",
      description: "Check deployments that redirect to a login page",
    },
    {
      ...f[1],
      name: "nextjs-bundler",
      description: "Next.js bundler configuration",
    },
    {
      ...f[2],
      name: "components",
      description: "Build a frontend design system",
    },
  ]);
  expect((await router.find("build a login page")).results).toEqual([]);
  expect(
    (await router.find("build a login page using next js")).results,
  ).toEqual([]);
});

const topics = [
  ["pr-review", "Review a pull request before merging"],
  ["python-testing", "Unit tests using pytest"],
  ["database-migrations", "Schema changes and rollbacks"],
  ["github-actions", "Set up continuous integration"],
  ["find-bugs", "Check branch changes for defects"],
  ["docker-patterns", "Dockerizing applications in containers"],
  [
    "log-analysis",
    "Read logs from Python services using Docker in GitHub Actions to find bugs",
  ],
].map(([name, description], i) => ({ ...f[i], name, description }));

it.each(agents)(
  "ranks relevant guides across task types for %s",
  async (agent) => {
    const r = new Router(topics);
    for (const [i, task] of [
      "review my pull request",
      "write unit tests in python",
      "please plan a database migration for our app",
      "set up GitHub Actions for CI",
      "find bugs in my code",
      "dockerize my app",
    ].entries()) {
      expect((await r.find(task, { agent })).results[0]?.id, task).toBe(
        topics[i].id,
      );
    }
  },
);
it("recovers strong metadata evidence when the model abstains", async () => {
  const vectors = new Float32Array(topics.length * 384).fill(1);
  const r = new Router(
    topics,
    undefined,
    {
      embed: async () => vectors.slice(0, 384),
      rank: async () => 0.01,
      close: async () => {},
    },
    vectors,
  );
  expect(
    (await r.find("check my database migration for a rollback")).results[0]?.id,
  ).toBe(topics[2].id);
  expect(
    (
      await r.find("find bugs in my code", { blocked: [topics[4].id] })
    ).results.some((x) => x.id === topics[4].id),
  ).toBe(false);
  expect((await r.find("please help me with this")).results).toEqual([]);
});

it("does not substitute a specialist guide when the general one requires Bash", async () => {
  const r = new Router([
    { ...topics[5], requires: { ...topics[5].requires, bash: true } },
    {
      ...f[6],
      name: "docker-storage-cleanup",
      description: "Remove old Docker containers",
    },
  ]);
  const reply = await r.find("dockerize my app", { bash: false });
  expect(reply.results).toEqual([]);
  expect(reply.tip).toContain("Bash");
  expect(
    (await r.find("dockerize my app", { bash: false, blocked: [topics[5].id] }))
      .tip,
  ).not.toContain("Bash");
});

it("uses positive and negative capability phrases across every host", async () => {
  const skills = [
    {
      ...f[0],
      name: "retention-audit",
      triggers: ["archive expired partitions"],
      anti_triggers: ["restore deleted partitions"],
    },
    {
      ...f[1],
      name: "retention-restore",
      triggers: ["restore deleted partitions"],
    },
  ];
  const router = new Router(skills);
  for (const agent of agents) {
    expect(
      (
        await router.find("help with this", {
          agent,
          intents: ["archive expired partitions"],
          technologies: ["warehouse"],
          task_type: "maintenance",
        })
      ).results[0]?.id,
    ).toBe(f[0].id);
    expect(
      (
        await router.find("help with this", {
          agent,
          intents: ["restore deleted partitions"],
        })
      ).results[0]?.id,
    ).toBe(f[1].id);
    expect(
      (
        await router.find(
          "archive expired partitions and restore deleted partitions",
          { agent },
        )
      ).results.map((x) => x.id),
    ).not.toContain(f[0].id);
  }
});

it("ignores question words and requests for explanations as routing evidence", async () => {
  const router = new Router([
    {
      ...f[0],
      name: "signal-forms",
      description: "Explain what forms are and how many there are",
    },
  ]);
  expect((await router.find("explain how rain forms")).results).toEqual([]);
  expect((await router.find("how many planets are there")).results).toEqual([]);
});

it("uses ordinary words for tasks without needing a framework or exact skill name", async () => {
  const guides = [
    ["frontend-design", "Visual appearance of new UI"],
    ["responsive-layout", "Mobile web interfaces and layouts"],
    ["code-review", "Review repository changes for correctness"],
    ["performance-tuning", "Optimize slow applications"],
    ["ci-automation", "Automated testing of GitHub commits"],
    ["docker-patterns", "Container environments for applications"],
    ["billing-integration", "Accept payment on a website"],
  ].map(([name, description], i) => ({ ...f[i], name, description }));
  const router = new Router(guides);
  for (const [i, task] of [
    "Create a stylish website for a music club",
    "Make the site work on a phone",
    "check the changes I made for mistakes",
    "My app is running slowly",
    "test my commits automatically on github",
    "put the application in a container",
    "add payments to my website",
  ].entries())
    expect((await router.find(task)).results[0]?.id, task).toBe(guides[i].id);
  for (const task of [
    "my train is slow",
    "what phone should I buy",
    "can you check the weather",
  ])
    expect((await router.find(task)).results, task).toEqual([]);
});
