import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { agents } from "../packages/core/src/schema";
import { Router } from "../packages/core/src/router";
import { Store } from "../packages/core/src/store";

// Development regressions, separate from independent benchmark labels.
// Run after building with a local catalog and models. No agent settings change.
const cases = [
  ["I need a website for my gym", "frontend-design"],
  ["Create a blog in React", "frontend-patterns"],
  ["make this website mobile friendly", "responsive-design"],
  ["built a login page", "frontend-design"],
  [
    "build a login page using next js",
    "frontend-patterns",
    "nextjs-app-router-patterns",
  ],
  ["create an admin dashboard", "frontend-design", "kpi-dashboard-design"],
  ["find bugs in my code", "find-bugs", "debugging-strategies"],
  [
    "review my pull request",
    "pr-review-expert",
    "code-review",
    "ponytail-review",
  ],
  ["dockerize my app", "docker-patterns", "docker-project-foundations"],
  ["set up GitHub Actions for CI", "github-actions-templates"],
  [
    "optimize slow SQL queries",
    "sql-optimization-patterns",
    "sql-database-assistant",
  ],
  ["blorp quux"],
  ["Do not use GitHub Actions"],
  ["what is the capital of France"],
  ["make a sandwich"],
];
const catalog = resolve("catalog/build");
const keywords = new Router(new Store(catalog, () => false).visible());
const dir = mkdtempSync(join(tmpdir(), "skillpick-routing-"));
const home = join(dir, ".skillpick");
let checked = 0;
try {
  mkdirSync(join(home, "versions"), { recursive: true });
  writeFileSync(join(home, "current"), "local");
  symlinkSync(catalog, join(home, "versions/local"), "junction");
  for (const agent of agents) {
    const client = new Client({ name: "routing-check", version: "1" });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [resolve("dist/server.js"), agent],
          env: { HOME: dir, USERPROFILE: dir },
          cwd: dir,
        }),
      );
      const schema = (await client.listTools()).tools.find(
        (t) => t.name === "find_skills",
      );
      assert.ok(schema);
      for (const key of ["intents", "technologies", "task_type"])
        assert.ok(JSON.stringify(schema.inputSchema).includes('"' + key + '"'));
      // Same ambiguous text with different agent interpretations. A cache
      // keyed only by task would return the first result for both calls.
      for (const [goal, technology, expected] of [
        [
          "continuous integration workflows",
          "GitHub Actions",
          "github-actions-templates",
        ],
        ["latency dashboards", "Grafana", "grafana-dashboards"],
      ]) {
        const context = {
          intents: [goal],
          technologies: [technology],
          task_type: "implementation",
        };
        const call = await client.callTool({
          name: "find_skills",
          arguments: { task: "Set this up", context },
        });
        assert.ok(!call.isError);
        const result = JSON.parse((call.content as { text: string }[])[0].text);
        assert.equal(
          result.results[0]?.name,
          expected,
          agent + " " + technology,
        );
        checked++;
      }
      const shop = await client.callTool({
        name: "find_skills",
        arguments: {
          task: "Use Skillpick to make a website with Stripe payments and deploy it to Vercel",
          context: { bash: true },
        },
      });
      assert.ok(!shop.isError);
      const picks = JSON.parse(
        (shop.content as { text: string }[])[0].text,
      ).results;
      assert.deepEqual(
        picks.map((x: { name: string }) => x.name),
        ["frontend-design", "stripe-integration", "vercel-deploy"],
        agent + " online store",
      );
      checked++;
      const multi =
        "Create a Grafana dashboard and then set up GitHub Actions for CI";
      const call = await client.callTool({
        name: "find_skills",
        arguments: { task: multi, context: { bash: false } },
      });
      assert.ok(!call.isError);
      for (const reply of [
        JSON.parse((call.content as { text: string }[])[0].text),
        await keywords.find(multi, { agent, bash: false }),
      ]) {
        assert.deepEqual(
          reply.results.map((x: { name: string }) => x.name),
          ["grafana-dashboards", "github-actions-templates"],
          agent + " " + reply.engine,
        );
        checked++;
      }
      for (const bash of [true, false])
        for (const [task, ...labels] of cases) {
          // Some catalog guides require Bash and have no light version.
          const expected = labels.filter((name) =>
            keywords.skills.some(
              (s) =>
                s.name === name &&
                s.compat[agent] !== "no" &&
                (bash ||
                  (!s.requires.bash && !s.has_scripts) ||
                  s.light_version_path),
            ),
          );
          if (bash && labels.length)
            assert.ok(expected.length, "Missing guide for " + task);
          const call = await client.callTool({
            name: "find_skills",
            arguments: { task, context: { bash } },
          });
          const block = call.content as { text: string }[];
          assert.ok(!call.isError, agent + " " + task);
          const hybrid = JSON.parse(block[0].text);
          assert.equal(hybrid.engine, "hybrid");
          for (const reply of [
            hybrid,
            await keywords.find(task, { agent, bash }),
          ]) {
            const name = reply.results[0]?.name;
            if (expected.length ? !expected.includes(name) : !!name) {
              console.error({
                agent,
                bash,
                task,
                engine: reply.engine,
                expected,
                name,
              });
              process.exitCode = 1;
            }
            checked++;
          }
        }
    } finally {
      await client.close();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(
  "Checked",
  checked,
  "routing cases across",
  agents.length,
  "agent configurations",
);
