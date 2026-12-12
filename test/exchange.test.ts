import { it, expect, vi, afterEach, beforeEach } from "vitest";
import { join } from "node:path";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { batches, instructions } from "../packages/pipeline/src/evals";
import {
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
