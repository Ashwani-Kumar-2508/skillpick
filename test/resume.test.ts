import { it, expect, vi } from "vitest";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { fixtures } from "./fixtures/catalog";
import { coverCore } from "../packages/pipeline/src/core-selection";
import {
  scoreFile,
  scoringContext,
  scorePrompts,
  embedTexts,
} from "../packages/pipeline/src/self-test";

const names = [
  "planning",
  "tdd",
  "debugging",
  "code-review",
  "writing",
  "security-audit",
  "verification-before-completion",
  "frontend-design",
  "filler",
  "design-taste",
];
const ranked = names.map((name, i) => ({
  ...fixtures[i],
  name,
  category: i === 8 || i === 9 ? "popular" : "vendor",
  link_only: i === 7,
}));
it("reserves a standard local frontend skill without sacrificing another core slot or category", () => {
  const { skills, core } = coverCore(ranked.slice(0, 9), ranked);
  expect(core).toHaveLength(8);
  expect(new Set(core).size).toBe(8);
  expect(core[4]).toBe(ranked[9].id);
  expect(skills).toHaveLength(9);
  expect(skills).toContain(ranked[7]);
  expect(skills).not.toContain(ranked[8]);
  expect(() => coverCore(skills.slice(0, 8), ranked.slice(0, 9))).toThrow(
    /frontend-design/,
  );
});
it("assigns distinct skills even when planning also matches writing", () => {
  const a = ranked.map((x) => ({ ...x }));
  a[0].name = "writing-plans";
  a[4].name = "planning";
  const { core } = coverCore(a, a);
  expect(core[0]).toBe(a[4].id);
  expect(core[5]).toBe(a[0].id);
});
it("resumes completed scores, records live progress and invalidates only unsafe reuse", async () => {
  const work = mkdtempSync(join(tmpdir(), "self-test-"));
  try {
    const skills = structuredClone(fixtures.slice(0, 2));
    const rows = skills.map((s) => ({ s, body: "example" }));
    const prompts = skills.map((s) => ({
      id: s.id,
      should_trigger: Array(10).fill("yes"),
      should_not_trigger: Array(10).fill("no"),
      source: "agent" as const,
    }));

    const log = vi.fn();
    const find = vi.fn(async (p: string) =>
      p === "yes" ? skills.map((s) => s.id) : [],
    );
    const run = () =>
      scorePrompts(work, scoringContext(rows, false), prompts, find, log);
    let calls = 0;
    find.mockImplementationOnce(async () => skills.map((s) => s.id));
    find.mockImplementation(async (p) => {
      if (++calls === 20) throw Error("interrupt");
      return p === "yes" ? skills.map((s) => s.id) : [];
    });
    await expect(run()).rejects.toThrow("interrupt");
    expect(
      JSON.parse(readFileSync(join(work, "progress.json"), "utf8")),
    ).toMatchObject({ completed: 20, total: 40 });
    find.mockClear();
    expect(await run()).toEqual([20, 20]);
    expect(find).toHaveBeenCalledTimes(20);
    expect(log.mock.calls.flat().join(" ")).toMatch(/40\/40.*100/);
    prompts[1].should_trigger[0] = "no";
    find.mockClear();
    expect(await run()).toEqual([20, 19]);
    expect(find).toHaveBeenCalledTimes(20);
    writeFileSync(
      scoreFile(work, scoringContext(rows, false), prompts[0]),
      '{"right":0,"checksum":"wrong"}',
    );
    find.mockClear();
    expect(await run()).toEqual([20, 19]);
    expect(find).toHaveBeenCalledTimes(20);
    expect(scoringContext(rows, false)).not.toEqual(scoringContext(rows, true));
    rows[1].body = "different";
    find.mockClear();
    await run();
    expect(find).toHaveBeenCalledTimes(40);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
it("reuses verified embedding checkpoints and recomputes changed input", async () => {
  const work = mkdtempSync(join(tmpdir(), "embed-"));
  try {
    const embed = vi.fn(async (t: string) =>
      new Float32Array(384).fill(t.length),
    );
    await embedTexts(work, ["example"], embed);
    expect((await embedTexts(work, ["example"], embed))[0]).toBe(7);
    expect(embed).toHaveBeenCalledTimes(1);
    const folder = join(work, "embeddings");
    writeFileSync(
      join(folder, readdirSync(folder)[0]),
      Buffer.alloc(64 + 1536),
    );
    expect((await embedTexts(work, ["example"], embed))[0]).toBe(7);
    expect((await embedTexts(work, ["new"], embed))[0]).toBe(3);
    expect(embed).toHaveBeenCalledTimes(3);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
