import { checkTrainingOverlap } from "./independence";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { agents } from "../packages/core/src/schema";
import { Store } from "../packages/core/src/store";
import { sha } from "../packages/core/src/router";
import { checkRelevance } from "./metrics";

// The expected public name is deliberately publisher-independent.
// Exercise the installed protocol, including serialization and response limits.
const catalog = resolve("catalog/build");
const skills = new Store(catalog, () => false).visible();
const file = readFileSync("benchmarks/generalization.jsonl", "utf8").replace(
  /\r\n/g,
  "\n",
);
const schema = z
  .object({
    task: z.string().trim().min(1),
    name: z.string().min(1).optional(),
  })
  .strict();
const rows = file
  .trim()
  .split("\n")
  .map((x) => schema.parse(JSON.parse(x)));
checkTrainingOverlap(rows);
const positives = rows.filter((x) => x.name).length,
  negatives = rows.length - positives;
assert.equal(new Set(rows.map((x) => x.task.toLowerCase())).size, rows.length);
assert.equal(positives, 150);
assert.equal(negatives, 50);
const only = process.argv.indexOf("--agent");
const hosts =
  only === -1 ? agents : agents.filter((a) => a === process.argv[only + 1]);
assert.ok(hosts.length);
console.log(
  JSON.stringify({
    suite: sha(file),
    catalog: sha(readFileSync(join(catalog, "catalog.json"))),
    positives,
    negatives,
  }),
);
for (const host of hosts) {
  for (const row of rows)
    if (row.name)
      assert.ok(
        skills.some((s) => s.name === row.name && s.compat[host] !== "no"),
        "Unknown or unavailable label " + row.name,
      );
  const dir = mkdtempSync(join(tmpdir(), "skillpick-evaluation-"));
  const home = join(dir, ".skillpick");
  const client = new Client({ name: "generalization", version: "1" });
  try {
    mkdirSync(join(home, "versions"), { recursive: true });
    writeFileSync(join(home, "current"), "local");
    symlinkSync(catalog, join(home, "versions/local"), "junction");
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("dist/server.js"), host],
        env: { HOME: dir, USERPROFILE: dir },
        cwd: dir,
      }),
    );
    let answered = 0,
      first = 0,
      three = 0,
      unrelated = 0;
    const times: number[] = [];
    for (const { task, name } of rows) {
      const start = performance.now();
      const reply = await client.callTool({
        name: "find_skills",
        arguments: { task, context: { bash: true } },
      });
      times.push(performance.now() - start);
      assert.ok(!reply.isError);
      const parsed = JSON.parse((reply.content as { text: string }[])[0].text);
      assert.equal(parsed.engine, "hybrid");
      const picks: string[] = parsed.results.map(
        (x: { name: string }) => x.name,
      );
      if (picks.length) answered++;
      if (name) {
        first += Number(picks[0] === name);
        three += Number(picks.includes(name));
      } else unrelated += Number(picks.length > 0);
      if (process.argv.includes("--details") && name !== picks[0])
        console.error({ task, name, picks });
    }
    const score = {
      precision: answered ? first / answered : null,
      hit3: three / positives,
      fpr: unrelated / negatives,
    };
    const warm = times.slice(1).sort((a, b) => a - b);
    const p95 = Math.round(warm[Math.ceil(warm.length * 0.95) - 1]);
    console.log(
      JSON.stringify({
        host,
        answered,
        first,
        three,
        unrelated,
        ...score,
        p95,
      }),
    );
    try {
      checkRelevance(score);
      assert.ok(p95 < 300, "warm p95");
    } catch (error) {
      console.error(host, (error as Error).message);
      process.exitCode = 1;
    }
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
