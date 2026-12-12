import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { inspect, scanExternal } from "../packages/pipeline/src/security";
import { preflight } from "../packages/pipeline/src/preflight";
import { randomBytes } from "node:crypto";
preflight();
const dir = mkdtempSync(join(tmpdir(), "scanner-"));
try {
  const { mkdirSync } = await import("node:fs");
  const base = join(dir, "fixture");
  mkdirSync(base);
  writeFileSync(
    join(base, "SKILL.md"),
    "---\nname: fixture\ndescription: Clean scanner control\n---\nControl",
  );
  const file = join(base, "example.py");
  writeFileSync(file, "# clean control\n");
  assert.equal(inspect(base).files.size, 2);
  writeFileSync(file, "# defanged eval( marker\n");
  assert.throws(() => inspect(base), /^Error: semgrep$/);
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
