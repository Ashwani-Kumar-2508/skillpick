import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { atomic } from "../../core/src/store";
import { status } from "./exchange";
import { build } from "./build";
import { scanExternal } from "./security";
export async function dryRun(
  scan: (root: string) => unknown = scanExternal,
  allowShort = false,
) {
  const base = mkdtempSync(join(tmpdir(), "skillpick-dry-"));
  try {
    const root = join(base, "skills");
    for (let i = 0; i < 30; i++) {
      const name = "unit" + i;
      atomic(
        join(root, name, "SKILL.md"),
        "---\nname: " +
          name +
          "\ndescription: fixture " +
          i +
          "\n---\nbody" +
          i,
      );
    }
    scan(root);
    const result = await build(
      base,
      [
        {
          root,
          repo: "fixture/skills",
          commit: "0".repeat(40),
          category: "named",
          license: "MIT",
          stars: 1,
          last: "2026-01-01",
        },
      ],
      { fixture: true, count: allowShort ? 1200 : 24, allowShort },
    );
    const summary = status(join(base, ".work/evals"));
    if (
      !("pending" in result) ||
      result.pending !== 30 ||
      summary.todo !== 2 ||
      summary.done !== 0 ||
      summary.invalid !== 0
    )
      throw Error("Fixture handoff mismatch");
    return { fixtureSkills: 30, stage: "Antigravity handoff", ...summary };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}
