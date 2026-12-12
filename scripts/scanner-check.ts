import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { inspect, scanExternal } from "../packages/pipeline/src/security";
import { preflight } from "../packages/pipeline/src/preflight";
import { randomBytes } from "node:crypto";
preflight();
const dir = mkdtempSync(join(tmpdir(), "scanner-"));
try {
  const { mkdirSync } = await import("node:fs");
  // The developer scan must skip excluded trees even without a Git checkout.
  copyFileSync(".semgrepignore", join(dir, ".semgrepignore"));
  const marker = "# defanged " + "eval" + "( marker\n";
  writeFileSync(join(dir, "control.py"), marker);
  for (const folder of [
    "catalog/.work/repos",
    "catalog/.work/evals",
    "packages/core/cache",
    ".skillpick-pipeline/repos",
    "test/clones",
  ]) {
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, "sentinel.py"), marker);
  }
  const own = spawnSync(
    "semgrep",
    [
      "scan",
      "--metrics=off",
      "--disable-version-check",
      "--config",
      resolve("catalog/semgrep.yaml"),
      "--json",
      ".",
    ],
    {
      encoding: "utf8",
      cwd: dir,
      timeout: 120000,
      env: { ...process.env, GITHUB_TOKEN: "" },
    },
  );
  assert.equal(own.status, 0, own.stderr);
  const report = JSON.parse(own.stdout);
  assert.deepEqual(
    report.paths.scanned.filter((p: string) => p !== ".semgrepignore"),
    ["control.py"],
  );
  assert.equal(report.results.length, 1);
  const base = join(dir, ".skillpick-pipeline", "repos", "fixture");
  mkdirSync(base, { recursive: true });
  writeFileSync(
    join(base, "SKILL.md"),
    "---\nname: fixture\ndescription: Clean scanner control\n---\nControl",
  );
  const file = join(base, "example.py");
  writeFileSync(file, "# clean control\n");
  assert.equal(inspect(base).files.size, 2);
  writeFileSync(file, marker);
  assert.ok(inspect(base).findings.includes("semgrep"));
  writeFileSync(
    file,
    '# github_token = "' +
      "ghp" +
      "_" +
      randomBytes(18).toString("hex") +
      '"\n',
  );
  assert.throws(() => scanExternal(base), /^Error: gitleaks$/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
