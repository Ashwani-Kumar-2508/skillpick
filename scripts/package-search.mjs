import { mkdirSync, writeFileSync, symlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const [dist, catalog] = process.argv.slice(2);
const root = join(homedir(), ".skillpick");
assert.equal(process.cwd(), homedir());
const versions = join(root, "versions");
mkdirSync(versions);
const link = join(versions, "local-probe");
symlinkSync(catalog, link, "junction");
try {
  writeFileSync(join(root, "current"), "local-probe", { flag: "wx" });
  writeFileSync(
    "peak.mjs",
    'process.on("exit",()=>requirePeak());function requirePeak(){console.log(JSON.stringify({peak:process.resourceUsage().maxRSS/1024}))}',
    { flag: "wx" },
  );
  const lines = execFileSync(
    process.execPath,
    [
      "--import",
      "./peak.mjs",
      join(dist, "cli.js"),
      "search",
      "Create a GitHub Actions workflow for CI and CD",
      "--json",
    ],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/);
  const reply = JSON.parse(lines[0]),
    { peak } = JSON.parse(lines[1]);
  console.log({
    engine: reply.engine,
    first: reply.results[0]?.name,
    processPeakMiB: peak,
  });
  assert.equal(reply.engine, "hybrid");
  assert.ok(peak < 350, "CLI peak memory exceeded 350 MiB");
} finally {
  unlinkSync(link);
}
