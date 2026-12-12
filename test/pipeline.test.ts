import { it, expect } from "vitest";
import { join } from "node:path";
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { build } from "../packages/pipeline/src/build";
import { scan, repoSignal, rules } from "../packages/pipeline/src/security";
import { validate } from "../packages/pipeline/src/evals";
import samples from "./fixtures/malicious/samples.json";
import { Store, atomic, read } from "../packages/core/src/store";
it("rejects every security sample", () => {
  expect(Object.keys(samples)).toEqual(Object.keys(rules));
  for (const [name, s] of Object.entries(samples))
    expect(scan(s, "clean")).toBe(name);
  expect(scan("clean", "а")).toBe("homoglyph");
  const meta = {
    archived: false,
    owner: 1,
    stars: 0,
    created: new Date().toISOString(),
  };
  for (const flag of [
    { archived: true },
    { owner: 2 },
    { stars: 200 },
    { typosquat: true },
  ])
    expect(repoSignal({ ...meta, ...flag }, 1)).toBeTruthy();
  expect(scan("plain text", "clean")).toBeUndefined();
});
// Opaque word-count sentinels only. No natural language evaluations.
function mock({ batch, skills }: any) {
  return {
    batch,
    results: skills.map((s: any) => {
      const tokens = (label: string) =>
        Array.from({ length: 10 }, (_, i) =>
          [
            "x",
            "y",
            "z",
            "a",
            "b",
            s.id.replaceAll("/", "").replace("unit", ""),
            label,
            i,
          ].join(" "),
        );
      return {
        id: s.id,
        should_trigger: tokens("p"),
        should_not_trigger: tokens("n"),
      };
    }),
  };
}
it("resumes, rejects invalid batches and combines imports with mock outputs", async () => {
  const base = mkdtempSync(join(tmpdir(), "fixture-"));
  try {
    atomic(join(base, "tools.yaml"), readFileSync("catalog/tools.yaml"));
    for (let i = 0; i < 30; i++)
      atomic(
        join(base, "src/unit" + i + "/SKILL.md"),
        "---\nname: unit" +
          i +
          "\ndescription: fixture " +
          i +
          "\n---\nbody" +
          (i === 29 ? 0 : i),
      );
    const src = {
      repo: "owner/repo",
      root: join(base, "src"),
      commit: "a".repeat(40),
      category: "named",
      stars: 1,
      last: "2026-01-01",
      license: "MIT",
    };
    const sources = [src, { ...src, license: "invalid" }];
    const opts = { fixture: true, count: 22 };
    await expect(
      build(base, sources, { ...opts, stopAfter: 4 }),
    ).rejects.toThrow("Interrupted");
    const pending = await build(base, sources, opts);
    if (!("pending" in pending)) throw Error("missing pause");
    expect(pending.pending).toBe(28);
    expect(pending.excluded.duplicate).toBe(1);
    const dir = join(base, ".work/evals"),
      name = "batch-001.json",
      todo = join(dir, "todo", name),
      done = join(dir, "done", name);
    const input = JSON.parse(read(todo));
    expect(() =>
      validate({ batch: "001", results: [] }, "001", input.skills),
    ).toThrow();
    atomic(done, "{bad");
    await build(base, sources, opts);
    expect(existsSync(done)).toBe(false);
    atomic(done, JSON.stringify(mock(input)));
    const report = await build(base, sources, {
      ...opts,
      mode: "local",
      generate: async (data) => mock(data),
    });
    if ("pending" in report) throw Error("unexpected pause");
    expect(report.skills).toBe(22);
    expect(report.evals?.agent).toBeGreaterThan(0);
    expect(report.evals?.local).toBeGreaterThan(0);
    const db = new Store(join(base, "build"));
    expect(db.data.skills).toHaveLength(22);
    expect((await db.router()).router.skills).toHaveLength(22);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
