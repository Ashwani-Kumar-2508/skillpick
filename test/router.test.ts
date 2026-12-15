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

const goals = [
  {
    ...f[0],
    name: "go-concurrency",
    description: "Channels, goroutines and cancellation via context in Go",
  },
  {
    ...f[1],
    name: "marketing-context",
    description: "Set up shared marketing context",
  },
  {
    ...f[2],
    name: "grafana-dashboards",
    description: "Visualize latency in Grafana dashboards",
  },
  {
    ...f[3],
    name: "github-actions",
    description: "Automate CI with GitHub Actions",
  },
];
it("prefers a distinctive pair in the description over a generic title overlap", async () => {
  const reply = await new Router([...goals, ...f.slice(4)]).find(
    "Stop stuck goroutines when the parent context expires",
  );
  expect(reply.results.map((x) => x.id)).toEqual([f[0].id]);
});
it("keeps independent goals in order across hosts without bypassing constraints", async () => {
  const task =
    "Visualize latency in Grafana dashboards and then automate CI with GitHub Actions";
  const r = new Router(goals);
  for (const agent of agents) {
    expect((await r.find(task, { agent })).results.map((x) => x.id)).toEqual([
      f[2].id,
      f[3].id,
    ]);
    expect(
      (await r.find(task, { agent, blocked: [f[2].id] })).results.map(
        (x) => x.id,
      ),
    ).toEqual([f[3].id]);
  }
  const conflict = new Router([
    ...goals.slice(0, 3),
    { ...goals[3], conflicts_with: [f[2].id] },
  ]);
  expect((await conflict.find(task)).results.map((x) => x.id)).toEqual([
    f[2].id,
  ]);
});
it("uses separate host goals for underspecified tasks", async () => {
  const reply = await new Router(goals).find("Set both up", {
    intents: [
      "automate CI with GitHub Actions",
      "visualize latency in Grafana dashboards",
    ],
  });
  expect(reply.results.map((x) => x.id)).toEqual([f[3].id, f[2].id]);
});
it("honors explicit exclusions even when host hints repeat them", async () => {
  const r = new Router(goals);
  const reply = await r.find(
    "Visualize latency in Grafana dashboards without GitHub Actions",
    { technologies: ["GitHub Actions"] },
  );
  expect(reply.results.map((x) => x.id)).toEqual([f[2].id]);
  expect((await r.find("Do not use GitHub Actions")).results).toEqual([]);
});
it("recognizes equivalent technical phrases across noisy requests", async () => {
  const r = new Router([
    {
      ...f[0],
      name: "openapi-specification",
      description: "Generate API documentation",
    },
    {
      ...f[1],
      name: "postgresql-schema",
      description: "Choose appropriate database types",
    },
    { ...f[2], name: "ml-workflow", description: "Train and deploy models" },
    ...f.slice(3),
  ]);
  for (const [i, q] of [
    "Could you document my endpoints in Swagger please?",
    "Decide which types to store in Postgres",
    "Set up a machine learning workflow for my team",
  ].entries())
    expect((await r.find(q)).results[0]?.id, q).toBe(f[i].id);
});
it("does not interpret a negated technology as a separate requested goal", async () => {
  const r = new Router(goals);
  expect(
    (
      await r.find(
        "Don't use GitHub Actions and then visualize latency in Grafana dashboards",
      )
    ).results.map((x) => x.id),
  ).toEqual([f[2].id]);
});
it("requires a subject as well as generic naming words", async () => {
  const r = new Router([
    {
      ...f[0],
      name: "company-name",
      description: "Suggest a company name for a brand",
    },
  ]);
  expect((await r.find("Suggest a name for our kitten")).results).toEqual([]);
  expect((await r.find("Suggest a name for our company")).results[0]?.id).toBe(
    f[0].id,
  );
});
it("prefers a requested target version to a migration that only mentions it as a source", async () => {
  const r = new Router([
    {
      ...f[0],
      name: "widget-upgrade-v9",
      description: "Upgrade Widget from 8 to 9",
    },
    {
      ...f[1],
      name: "widget-upgrade-v8",
      description: "Upgrade Widget from v7 to v8",
    },
    ...f.slice(2),
  ]);
  expect((await r.find("Upgrade Widget to version 8")).results[0]?.id).toBe(
    f[1].id,
  );
});
it("keeps agent invocation wording and courtesy text from crowding out the actual task", async () => {
  const r = new Router(goals);
  expect(
    (
      await r.find(
        "Hey Codex, use Skillpick to automate CI with GitHub Actions, thanks for your help!",
      )
    ).results.map((x) => x.id),
  ).toEqual([f[3].id]);
});
it("does not split a test suite into a separate intent", async () => {
  const r = new Router(goals);
  const a = await r.find(
    "Visualize latency in Grafana dashboards and test suite timing",
  );
  expect(a.results.map((x) => x.id)).toEqual([f[2].id]);
});
it("avoids ranking incidental phrases in an unrelated description", async () => {
  const r = new Router([
    {
      ...f[0],
      name: "toolchain",
      description: "The right time to build a compiler is now",
    },
  ]);
  expect((await r.find("What time is it right now in Tokyo")).results).toEqual(
    [],
  );
});
it("routes explicit Skillpick invocations identically to their underlying task", async () => {
  const r = new Router(goals);
  await r.find("Automate CI with GitHub Actions");
  const reply = await r.find(
    "Hey Codex, use Skillpick to automate CI with GitHub Actions, thanks for your help!",
  );
  expect(reply.engine).toBe("cache");
});
it("does not turn excluded tools into goals or substitute a differently named guide", async () => {
  const r = new Router([
    ...goals,
    {
      ...f[4],
      name: "authoring-workflows",
      description: "GitHub Actions CI",
      triggers: ["GitHub Actions"],
    },
  ]);
  for (const q of [
    "Do not use GitHub Actions",
    "Please skip GitHub Actions",
    "avoid using GitHub Actions",
  ])
    expect(
      (await r.find(q, { technologies: ["GitHub Actions"] })).results,
      q,
    ).toEqual([]);
  const reply = await r.find(
    "Please skip GitHub Actions and create Grafana dashboards",
  );
  expect(reply.results.map((x) => x.id)).toEqual([f[2].id]);
});
it("keeps separate goals after a comma and then", async () => {
  const reply = await new Router(goals).find(
    "Visualize latency in Grafana dashboards, then automate CI with GitHub Actions",
  );
  expect(reply.results.map((x) => x.id)).toEqual([f[2].id, f[3].id]);
});
it("does not suggest a workflow for an excluded platform under a different title", async () => {
  const r = new Router([
    ...goals,
    {
      ...f[4],
      name: "authoring-github-workflows",
      description: "CI on GitHub Actions",
      triggers: ["ci"],
    },
  ]);
  expect(
    (await r.find("CI instead of GitHub Actions")).results.map((x) => x.id),
  ).not.toContain(f[4].id);
});
it("does not route presentation preferences as tasks", async () => {
  const r = new Router([
    {
      ...f[0],
      name: "research-first",
      description: "Explain the approach before coding",
    },
    {
      ...f[1],
      name: "meeting-summary",
      description: "Give a brief summary of meetings",
    },
    ...f.slice(2),
  ]);
  for (const task of [
    "Which planet has the most moons? Explain your approach first.",
    "What is the tallest mountain, and give me a brief summary.",
  ])
    expect((await r.find(task)).results, task).toEqual([]);
  expect((await r.find("Write a meeting summary")).results[0]?.id).toBe(
    f[1].id,
  );
});
it("recognizes a response preference after a Unicode dash", async () => {
  const r = new Router(goals);
  await r.find("Automate CI with GitHub Actions");
  expect(
    (
      await r.find(
        "Automate CI with GitHub Actions \u2014 outline your reasoning first.",
      )
    ).engine,
  ).toBe("cache");
});
it("distinguishes web creation from site planning, mobile layout and framework implementation", async () => {
  const records = [
    ["frontend-design", "Visual design for new UI"],
    ["frontend-patterns", "React and Next.js development patterns"],
    ["responsive-design", "Mobile web layouts and breakpoints"],
    ["site-architecture", "Plan sitemap links and site hierarchy"],
  ].map(([name, description], i) => ({ ...f[i], name, description }));
  const r = new Router(records);
  for (const [task, index] of [
    ["I need a website for my gym", 0],
    ["Make me a homepage", 0],
    ["create a blog in React", 1],
    ["make this website mobile friendly", 2],
    ["plan the sitemap and hierarchy of my website", 3],
  ] as const)
    expect((await r.find(task)).results[0]?.id, task).toBe(records[index].id);
  expect(
    (
      await r.find("I need a website for my gym", { blocked: [records[0].id] })
    ).results.map((x) => x.id),
  ).not.toContain(records[0].id);
});
it("identifies testing as the action when another guide names more framework details", async () => {
  const skills = [
    ["quartz-security", "Quartz view and account access policies"],
    ["quartz-tdd", "Test driven development and mocks for Quartz"],
    ["quartz-patterns", "Configure Quartz views"],
  ].map(([name, description], i) => ({ ...f[i], name, description }));
  const r = new Router(skills);
  for (const task of [
    "Add failing tests for the Quartz account view",
    "Mock the Quartz view for unit testing",
  ])
    expect((await r.find(task)).results[0]?.id, task).toBe(skills[1].id);
});
it("does not treat an investment portfolio as a website", async () => {
  const r = new Router([
    { ...f[0], name: "frontend-design", description: "Visual design for UI" },
  ]);
  expect(
    (await r.find("Create a portfolio of bonds and equities")).results,
  ).toEqual([]);
});
it("covers independent website requirements expressed as a list without losing the main deliverable", async () => {
  const skills = [
    ["frontend-design", "Create an original web interface"],
    ["stripe-integration", "Accept payments with Stripe"],
    ["vercel-deploy", "Deploy a website to Vercel"],
  ].map(([name, description], i) => ({ ...f[i], name, description }));
  const r = new Router(skills);
  const task =
    "Build me a shop website with Stripe payments and deploy it to Vercel";
  expect((await r.find(task)).results.map((x) => x.name)).toEqual(
    skills.map((x) => x.name),
  );
  expect(
    (await r.find(task, { blocked: [skills[1].id] })).results.map(
      (x) => x.name,
    ),
  ).toEqual([skills[0].name, skills[2].name]);
});
it("keeps the website as the primary deliverable when integrations are requested", async () => {
  const r = new Router([
    { ...f[0], name: "frontend-design", description: "Visual design for UI" },
    {
      ...f[1],
      name: "seo-audit",
      description: "Check a website for SEO issues",
    },
    { ...f[2], name: "responsive-design", description: "Mobile web layouts" },
  ]);
  for (const task of [
    "Create a website with SEO",
    "Put a shop online with checkout",
    "Make a mobile website for my cafe",
  ])
    expect((await r.find(task)).results[0]?.name, task).toBe("frontend-design");
});
it("does not substitute a narrow specialist for a plain request", async () => {
  const skills = [
    ["test-authoring", "Guidance for adding automated checks"],
    ["screen-reader-testing", "Test a web app with VoiceOver"],
    ["technical-writer", "Prepare reference guides and tutorials"],
    ["code-review", "Assess the changes in a branch"],
    ["api-review", "Review a specific HTTP contract"],
  ].map(([name, description], i) => ({ ...f[i], name, description }));
  const router = new Router(skills);
  for (const [task, index] of [
    ["Write tests for my app", 0],
    ["Write documentation", 2],
    ["Review my pull request", 3],
  ] as const)
    expect(
      (await router.find(task)).results.map((x) => x.name),
      task,
    ).toEqual([skills[index].name]);
});
