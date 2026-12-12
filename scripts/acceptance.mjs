// Operator gate for external inputs. Does not generate records or run ingestion.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { encode } from "gpt-tokenizer";
function benchmarkSet(name, min, fields) {
  const rows = readFileSync("benchmarks/" + name + ".jsonl", "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((x) => JSON.parse(x));
  assert.ok(
    new Set(rows.map((x) => x.task)).size >= min,
    "Missing distinct " + name + " examples",
  );
  for (const row of rows)
    for (const field of fields)
      assert.ok(typeof row[field] === "string" && row[field].trim());
}
function size(path) {
  return readdirSync(path, { withFileTypes: true }).reduce((n, x) => {
    const p = join(path, x.name);
    return n + (x.isDirectory() ? size(p) : statSync(p).size);
  }, 0);
}
const checks = {
  "installed footprint"() {
    assert.ok(process.argv[2], "Pass isolated npm install root");
    assert.ok(size(process.argv[2]) < 150 * 1024 * 1024);
  },
  "server startup and idle RSS"() {
    execFileSync(process.execPath, ["scripts/measure.mjs"], {
      stdio: "inherit",
    });
  },
  "golden examples"() {
    benchmarkSet("golden", 150, ["task", "id", "family"]);
  },
  "negative examples"() {
    benchmarkSet("negatives", 50, ["task"]);
  },
  "full catalog routing"() {
    const data = JSON.parse(readFileSync("catalog/build/catalog.json", "utf8"));
    assert.equal(data.skills.length, 1200);
    assert.equal(data.tools.length, 80);
    const result = execFileSync(
      process.execPath,
      ["--import", "tsx", "benchmarks/run.ts", "--budgets"],
      { encoding: "utf8" },
    );
    assert.ok(result.includes("hit1"));
  },
  "router body tokens"() {
    assert.ok(
      encode(readFileSync("router-skill/SKILL.md", "utf8")).length <= 500,
    );
  },
};
for (const [name, run] of Object.entries(checks))
  try {
    run();
  } catch (e) {
    console.error(name, e.message.split("\n")[0]);
    process.exitCode = 1;
  }
