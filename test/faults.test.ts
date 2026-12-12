import { it, expect, vi } from "vitest";
import { join } from "node:path";
import { symlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { parse } from "yaml";
import { fake } from "./fixtures/home";
import {
  Store,
  guarded,
  project,
  read,
  atomic,
} from "../packages/core/src/store";
import { agents, skill, tool } from "../packages/core/src/schema";
import {
  adapter,
  transaction,
  value,
  merge,
} from "../packages/cli/src/adapters";
import { fixtures } from "./fixtures/catalog";
import { cards } from "../packages/server/src/server";
import { models, names } from "../packages/core/src/models";
import { stack, Router } from "../packages/core/src/router";
it("rejects oversized files, digest changes, symlink escapes, lock conflicts and stale indexes", () => {
  const f = fake();
  try {
    const db = new Store(f.root),
      s = db.data.skills[0];
    expect(
      skill.safeParse({ ...s, files: [{ ...s.files[0], bytes: 204801 }] })
        .success,
    ).toBe(false);
    atomic(
      join(f.root, "skills", s.id, "SKILL.md"),
      "x".repeat(s.files[0].bytes),
    );
    expect(() => db.load(s.id)).toThrow("Digest");
    symlinkSync(f.home, join(f.root, "escape"), "junction");
    expect(() => guarded(f.root, "escape/current")).toThrow("Links");
    atomic(join(f.dir, ".skillpick.lock"), "<<<<<<< conflict");
    expect(() => project(f.dir)).toThrow();
    atomic(join(f.root, "catalog.json"), '{"schema":2}');
    expect(() => new Store(f.root)).toThrow("Update");
    expect(() =>
      transaction(f.dir, () => transaction(f.dir, () => true)),
    ).toThrow();
  } finally {
    f.cleanup();
  }
});
it("falls back if both model runtimes are missing", async () => {
  const f = fake(),
    warn = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    for (const name of names)
      atomic(join(f.dir, name, "onnx/model_quantized.onnx"), "");
    expect(await models(f.dir, f.home)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
  } finally {
    warn.mockRestore();
    f.cleanup();
  }
});
it("handles moved Node, Unicode homes and manual TOML edits", () => {
  for (const id of agents) {
    const a = adapter(id, "C:/example ü");
    expect(a.skillsDir()).toContain("ü");
    const before = id === "codex" ? "# keep\n" : '{"setting":true}';
    const old = value(id, "node-A"),
      next = value(id, "node-B");
    const updated = merge(id, merge(id, before, old), next, old);
    expect(updated).toContain("node-B");
    expect(merge(id, updated, undefined, next)).not.toContain("node-B");
  }
});
it("counts manifest dependencies and drops superseded results", async () => {
  const f = fake();
  try {
    atomic(
      join(f.dir, "package.json"),
      JSON.stringify({
        dependencies: Object.fromEntries(fixtures.map((x) => [x.name, "1"])),
      }),
    );
    expect(stack(f.dir)).toHaveLength(31);
    const r = new Router([
      { ...fixtures[0], supersedes: [fixtures[1].id] },
      fixtures[1],
    ]);
    expect((await r.find("fixture")).results).toHaveLength(1);
  } finally {
    f.cleanup();
  }
});
it("never launches a tool to detect it, discloses RTK ambiguity and account needs", () => {
  const f = fake();
  try {
    const list = tool.array().parse(parse(read("catalog/tools.yaml")));
    expect(list).toHaveLength(80);
    expect(new Set(list.map((t) => t.id)).size).toBe(80);
    mkdirSync(join(f.dir, "bin"));
    writeFileSync(
      join(f.dir, "bin", process.platform === "win32" ? "rtk.exe" : "rtk"),
      "not executable",
    );
    vi.stubEnv("PATH", join(f.dir, "bin"));
    expect(cards(list, "token savings")[0].already_installed).toContain(
      "rtk gain",
    );
    expect(cards(list, "Firebase")[0].needs_account).toBe(true);
    expect(cards(list, "")[0].warnings.length).toBeGreaterThan(0);
  } finally {
    vi.unstubAllEnvs();
    f.cleanup();
  }
});
