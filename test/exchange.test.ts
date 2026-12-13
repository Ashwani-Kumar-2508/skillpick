import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import {
  batches,
  instructions,
  validate,
} from "../packages/pipeline/src/evals";
import {
  check,
  status,
  exchange,
  evalOptions,
} from "../packages/pipeline/src/exchange";
import { read, atomic } from "../packages/core/src/store";
import { mock } from "./fixtures/mock";
let dir: string;
const rows = Array.from({ length: 121 }, (_, i) => ({
  id: "fixture/test/unit" + i,
  name: "unit" + i,
  family: "f" + i,
  description: "x" + i,
  body: "z",
}));
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "exchange-"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});
const generate = async (data: unknown) => mock(data);
function submit(name = "batch-001.json") {
  const raw = read(join(dir, "todo", name));
  atomic(join(dir, "done", name), JSON.stringify(mock(JSON.parse(raw))));
}
it("external is default and imports without a model call", async () => {
  await batches(dir, rows);
  expect(read(join(dir, "INSTRUCTIONS.md"))).toEqual(instructions);
  expect(instructions).toContain("Antigravity");
  const fn = vi.fn(generate);
  submit();
  expect(status(dir)).toEqual({
    todo: 6,
    done: 1,
    invalid: 0,
    sources: { agent: 20, local: 0, template: 0 },
  });
  await exchange(dir, [], vi.fn(), fn);
  expect(fn).not.toHaveBeenCalled();
  expect(existsSync(join(dir, "todo/batch-001.json"))).toBe(false);
});
it("estimates actual partial batch and cancels before inference", async () => {
  await batches(dir, rows.slice(0, 1));
  const fn = vi.fn(generate);
  const confirm = vi.fn(async () => {
    expect(console.error).toHaveBeenCalledWith(
      expect.stringMatching(/1 skills.*3 minutes.*3.98/),
    );
    return false;
  });
  expect((await exchange(dir, ["--local"], confirm, fn)).todo).toBe(1);
  expect(confirm).toHaveBeenCalledOnce();
  expect(fn).not.toHaveBeenCalled();
});
it("limits local generation to five pending batches across both workers", async () => {
  await batches(dir, rows);
  submit();
  const fn = vi.fn(generate),
    confirm = vi.fn(async () => true);
  expect(await exchange(dir, ["--local"], confirm, fn)).toEqual({
    done: 6,
    todo: 1,
    invalid: 0,
    sources: { agent: 20, local: 100, template: 0 },
  });
  expect(confirm).toHaveBeenCalledOnce();
  expect(fn).toHaveBeenCalledTimes(100);
  expect(existsSync(join(dir, "todo/batch-007.json"))).toBe(true);
});
it("uses a custom cap and skips confirmation only with yes", async () => {
  await batches(dir, rows);
  const confirm = vi.fn(async () => false);
  expect(
    (
      await exchange(
        dir,
        ["--local", "--max-batches", "2", "--yes"],
        confirm,
        generate,
      )
    ).done,
  ).toBe(2);
  expect(confirm).not.toHaveBeenCalled();
  expect(
    (
      await exchange(
        dir,
        ["--local", "--max-batches=1", "--yes"],
        confirm,
        generate,
      )
    ).done,
  ).toBe(3);
});
it("tracks invalid files and clears requeued state on correction", async () => {
  await batches(dir, rows);
  atomic(join(dir, "done/batch-001.json"), "{bad");
  expect(status(dir).invalid).toBe(1);
  expect((await exchange(dir, [])).invalid).toBe(1);
  submit();
  expect((await exchange(dir, [])).invalid).toBe(0);
});
it("counts mixed per-skill sources and preserves accepted imports", async () => {
  await batches(dir, rows.slice(0, 21));
  submit();
  await batches(
    dir,
    rows.slice(0, 21),
    "template",
    generate,
    (s) => mock({ batch: "002", skills: [s] }).results[0],
  );
  expect(status(dir).sources).toEqual({ agent: 20, local: 0, template: 1 });
});
it.each(["0", "-1", "2.5", "NaN", "9007199254740992"])(
  "rejects invalid cap %s",
  (value) => {
    expect(() => evalOptions(["--local", "--max-batches=" + value])).toThrow(
      "positive integer",
    );
  },
);
it("refuses conflicting modes or limits on template", () => {
  expect(() => evalOptions(["--local", "--template"])).toThrow();
  expect(() => evalOptions(["--template", "--max-batches", "2"])).toThrow();
  expect(evalOptions(["--template"]).mode).toBe("template");
});
it("refuses a local run without an exported shortlist", async () => {
  await expect(exchange(dir, ["--local", "--yes"])).rejects.toThrow(
    "No exported batches",
  );
});

it("checks active and legacy files without importing and prints every violation", async () => {
  await batches(dir, rows.slice(0, 21));
  const todo = join(dir, "todo/batch-001.json"),
    raw = read(todo);
  const data = mock(JSON.parse(raw));
  const p = "Please use UNIT0 to review this entire build";
  data.results[0].should_trigger[0] = p;
  data.results[0].should_not_trigger[2] = p;
  data.results[1].should_trigger.pop();
  const file = join(dir, "invalid/batch-001.json");
  atomic(file, JSON.stringify(data));
  submit("batch-002.json");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(check(dir).invalid).toBe(1);
  const report = JSON.parse(read(join(dir, "VALIDATION_REPORT.json")));
  expect(report.batches[0].issues.map((i: any) => i.rule)).toEqual([
    "skill-name",
    "skill-name",
    "duplicate",
    "count",
  ]);
  expect(log.mock.calls.flat().join(" ")).toContain(p);
  expect(log.mock.calls.flat().join(" ")).toContain(rows[1].id);
  expect(read(todo)).toBe(raw);
  expect(read(file)).toBe(JSON.stringify(data));
  expect(existsSync(join(dir, "source/batch-002.json"))).toBe(false);
});
it("keeps rejected originals across retries and corrections", async () => {
  await batches(dir, rows.slice(0, 1));
  const file = join(dir, "done/batch-001.json");
  atomic(file, "{bad");
  await exchange(dir, []);
  expect(read(join(dir, "done/batch-001.rejected.json"))).toBe("{bad");
  atomic(file, "bad again");
  await exchange(dir, []);
  submit();
  expect((await exchange(dir, [])).invalid).toBe(0);
  expect(read(join(dir, "done/batch-001.rejected.json"))).toBe("bad again");
  expect(read(join(dir, "done/batch-001.rejected.1.json"))).toBe("{bad");
});
it("accepts short requests and distinct punctuation and case, repairs mechanical noise", () => {
  const data = mock({ batch: "001", skills: rows.slice(0, 1) });
  const a = data.results[0].should_trigger;
  a.splice(
    0,
    3,
    "  Review “build” logs for errors.  ",
    'review "build" logs for errors.',
    'Review "build" logs for errors?',
  );
  expect(validate(data, "001", rows.slice(0, 1))[0].should_trigger[0]).toBe(
    'Review "build" logs for errors.',
  );
});
it("allows credential topics and decorators but rejects values, email, URLs and long numbers", () => {
  const data = mock({ batch: "001", skills: rows.slice(0, 1) });
  const prompts = data.results[0].should_trigger;
  prompts[0] =
    "Review password rotation and API key handling for @example/test";
  expect(validate(data, "001", rows.slice(0, 1))).toHaveLength(1);
  for (const token of [
    "password=hunter2",
    "API_KEY: abc",
    "secret token=abc",
    "a@example.com",
    "https://example.com",
    "123456789",
  ]) {
    prompts[0] = "Review the following sample input " + token;
    expect(() => validate(data, "001", rows.slice(0, 1))).toThrow();
  }
});
it("runs the token-free --check CLI without touching candidates, then persists repairs on import", async () => {
  const root = join(dir, "catalog/.work/evals");
  await batches(root, rows.slice(0, 1));
  const todo = join(root, "todo/batch-001.json"),
    file = join(root, "done/batch-001.json");
  const data = mock(JSON.parse(read(todo)));
  data.results[0].should_trigger[0] = "  Review “build” logs for errors.  ";
  const raw = JSON.stringify(data);
  atomic(file, raw);
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href,
      resolve("packages/pipeline/src/main.ts"),
      "evals",
      "--check",
    ],
    {
      cwd: dir,
      env: { ...process.env, GITHUB_TOKEN: undefined },
      encoding: "utf8",
    },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Batch 001 done/batch-001.json valid");
  expect(read(file)).toBe(raw);
  expect(existsSync(todo)).toBe(true);
  expect(JSON.parse(read(join(root, "VALIDATION_REPORT.json"))).invalid).toBe(
    0,
  );
  await exchange(root, []);
  expect(JSON.parse(read(file)).results[0].should_trigger[0]).toBe(
    'Review "build" logs for errors.',
  );
});
it("preserves literal code and rejects leaked IDs even when the name differs", () => {
  const data = mock({ batch: "001", skills: rows.slice(0, 1) });
  const prompts = data.results[0].should_trigger;
  prompts[0] = "Find every occurrence of `“literal”` in this document";
  expect(validate(data, "001", rows.slice(0, 1))[0].should_trigger[0]).toBe(
    prompts[0],
  );
  prompts[0] = "Run fixture/test/unit0 for this project now";
  expect(() => validate(data, "001", [{ ...rows[0], name: "other" }])).toThrow(
    /skill-id/,
  );
});
