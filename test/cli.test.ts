import { version as packageVersion } from "../package.json";
import { it, expect } from "vitest";
import { execa } from "execa";
import { fake } from "./fixtures/home";
import { agents } from "../packages/core/src/schema";
import { adapter, install, merge, value } from "../packages/cli/src/adapters";
import { read, atomic, Store } from "../packages/core/src/store";
import { existsSync } from "node:fs";
import { resolve, join } from "node:path";
import fc from "fast-check";
import { activate, rollback } from "../packages/cli/src/update";
import { zipSync } from "fflate";
import { sha } from "../packages/core/src/router";
it("runs packaged CLI for every adapter", async () => {
  const f = fake();
  const run = async (...args: string[]) =>
    JSON.parse(
      (
        await execa(
          process.execPath,
          [resolve("dist/cli.js"), ...args, "--json"],
          { env: f.env, cwd: f.dir },
        )
      ).stdout,
    );
  try {
    const originals = agents.map((id) =>
      id === "codex" ? "# keep\nx = 1\n" : '{ // keep\n"x":1,\n}',
    );
    agents.forEach((id, i) =>
      atomic(adapter(id, f.dir).mcpConfig(), originals[i]),
    );
    expect(
      (await run("install", "--dry-run", "--agent", ...agents)).changed,
    ).toHaveLength(70);
    expect(
      (await run("install", "--yes", "--agent", ...agents)).changed,
    ).toHaveLength(70);
    expect(
      (await run("install", "--yes", "--agent", ...agents)).changed,
    ).toEqual([]);
    for (const id of agents)
      expect(read(adapter(id, f.dir).mcpConfig())).toContain("keep");
    expect((await run("doctor", "--fix")).agents).toHaveLength(7);
    expect((await run("search", "keyword1")).results[0].name).toBe("item-1");
    for (const cmd of ["pin", "off", "unpin", "use", "export"])
      await run(cmd, "item-1");
    expect((await run("list")).blocked).toEqual([]);
    await run("uninstall", "--keep-data");
    agents.forEach((id, i) =>
      expect(read(adapter(id, f.dir).mcpConfig())).toBe(originals[i]),
    );
  } finally {
    f.cleanup();
  }
}, 60000);
it("merge properties and conflicts", () => {
  fc.assert(
    fc.property(fc.string(), (x) => {
      const raw = JSON.stringify({ x }),
        v = value("cursor"),
        updated = merge("cursor", raw, v);
      expect(JSON.parse(updated).x).toBe(x);
      expect(merge("cursor", updated, v)).toBe(updated);
      expect(() => merge("cursor", updated, {})).toThrow();
    }),
  );
  expect(() => merge("cursor", "{bad", {})).toThrow();
});
it("preserves manual edits", () => {
  const f = fake();
  try {
    const p = adapter("cursor", f.dir).mcpConfig();
    const op = (remove: boolean) =>
      install(
        ["cursor"],
        new Store(f.root),
        remove,
        false,
        f.dir,
        f.home,
        resolve("dist/server.js"),
        resolve("router-skill/SKILL.md"),
      );
    op(false);
    atomic(p, read(p).replace("{", '{"user":true,'));
    op(true);
    expect(JSON.parse(read(p)).user).toBe(true);
    expect(
      existsSync(join(f.dir, ".cursor/skills/skillpick-router/SKILL.md")),
    ).toBe(false);
  } finally {
    f.cleanup();
  }
});
it("rejects a colliding personal config and recovers an interrupted write", () => {
  const f = fake();
  try {
    const a = adapter("cursor", f.dir),
      p = a.mcpConfig();
    atomic(p, '{"mcpServers":{"skillpick":{"command":"user"}}}');
    const op = () =>
      install(
        ["cursor"],
        new Store(f.root),
        false,
        false,
        f.dir,
        f.home,
        resolve("dist/server.js"),
        resolve("router-skill/SKILL.md"),
      );
    expect(op).toThrow("already exists");
    atomic(join(f.home, "transaction.json"), JSON.stringify([[p, "{}"]]));
    op();
    expect(read(p)).toContain("server.js");
    expect(a.detect()).toBe(true);
    expect(adapter("antigravity", f.dir).mcpConfig(f.dir)).toContain(".agents");
  } finally {
    f.cleanup();
  }
});
it("atomic activation, invalid signature, corruption and rollback", () => {
  const f = fake();
  try {
    const state = join(f.dir, "updates");
    function bundle(n: number, bad = false) {
      const data = Buffer.from(
        read(join(f.root, "catalog.json")) + " ".repeat(n),
      );
      return zipSync({
        "manifest.json": Buffer.from(
          JSON.stringify({
            version: packageVersion,
            schema: 1,
            files: [
              { path: "catalog.json", bytes: data.length, sha256: sha(data) },
              ...["bm25.json", "vectors.f32"].map((path) => ({
                path,
                bytes: 0,
                sha256: sha(""),
              })),
            ],
          }),
        ),
        "manifest.sig": Buffer.of(1),
        "bm25.json": Buffer.alloc(0),
        "vectors.f32": Buffer.alloc(0),
        "catalog.json": bad ? Buffer.of(1) : data,
      });
    }
    const ok = () => {};
    const first = activate(bundle(1), state, ok);
    expect(() =>
      activate(bundle(2), state, () => {
        throw Error("bad signature");
      }),
    ).toThrow();
    expect(() => activate(bundle(2, true), state, ok)).toThrow();
    expect(read(join(state, "current"))).toBe(first);
    activate(bundle(2), state, ok);
    expect(rollback(state)).toBe(first);
  } finally {
    f.cleanup();
  }
});

it("exits successfully for help and reports the package version without a catalog", async () => {
  const cli = resolve("dist/cli.js");
  expect((await execa(process.execPath, [cli, "--help"])).stdout).toContain(
    "Usage: skillpick",
  );
  const version = JSON.parse(read("package.json")).version;
  for (const arg of ["version", "--version", "-V"])
    expect((await execa(process.execPath, [cli, arg])).stdout).toBe(version);
});

it("reports an incomplete model download without claiming models are ready", async () => {
  const f = fake();
  try {
    atomic(join(f.root, "models", "partial"), "not a model");
    const { stdout } = await execa(
      process.execPath,
      [resolve("dist/cli.js"), "doctor", "--json"],
      { env: f.env, cwd: f.dir },
    );
    expect(JSON.parse(stdout).models).toBe(false);
  } finally {
    f.cleanup();
  }
});
