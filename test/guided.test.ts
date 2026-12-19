import { it, expect, vi } from "vitest";
import { fake } from "./fixtures/home";
import { join } from "node:path";
import { existsSync, copyFileSync, mkdirSync, rmSync } from "node:fs";

it("asks before writing, supports cancellation and rejects temporary server paths", async () => {
  const f = fake();
  const streams = [process.stdin, process.stdout, process.stderr];
  const original = streams.map((s) =>
    Object.getOwnPropertyDescriptor(s, "isTTY"),
  );
  const choose = vi
    .fn()
    .mockReturnValueOnce("cancel")
    .mockReturnValue(["codex"]);
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const state = { dist: join(f.dir, "dist") };
  vi.resetModules();
  vi.doMock("node:os", async () => ({
    ...(await vi.importActual("node:os")),
    homedir: () => f.dir,
  }));
  vi.doMock("../packages/core/src/store", async () => ({
    ...(await vi.importActual("../packages/core/src/store")),
    get dist() {
      return state.dist;
    },
  }));
  vi.doMock("@clack/prompts", () => ({
    multiselect: choose,
    confirm,
    isCancel: (v: unknown) => v === "cancel",
  }));
  try {
    mkdirSync(join(f.dir, "router-skill"));
    copyFileSync("router-skill/SKILL.md", join(f.dir, "router-skill/SKILL.md"));
    const { run } = await import("../packages/cli/src/cli");
    const output = vi.spyOn(console, "log").mockImplementation(() => {});
    const info = vi.spyOn(console, "error").mockImplementation(() => {});
    streams.forEach((s) =>
      Object.defineProperty(s, "isTTY", { value: true, configurable: true }),
    );
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(new Uint8Array(5000000), {
          headers: { "content-length": "5000000" },
        }),
      );
    await run(["setup"]);
    await run(["setup"]);
    expect(fetch).not.toHaveBeenCalled();
    expect(existsSync(join(f.home, "installed.json"))).toBe(false);
    await run(["setup", "--light"]);
    expect(output.mock.calls[0][0]).toContain("codex");
    expect(info).toHaveBeenCalledWith(expect.stringContaining("Restart"));
    state.dist = join(f.dir, "_npx", "tmp", "dist");
    await expect(run(["setup", "--agent", "cursor"])).rejects.toThrow(
      "Install with npm",
    );
    await expect(run(["install", "--agent", "cursor"])).rejects.toThrow(
      "Temporary npx",
    );
    await expect(run(["doctor", "--fix"])).rejects.toThrow("Temporary npx");
    rmSync(join(f.home, "current"));
    await expect(run(["setup", "--light"])).rejects.toThrow();
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("5000000 / 5000000 bytes (100%) received"),
    );
    expect(existsSync(join(f.home, "current"))).toBe(false);
  } finally {
    streams.forEach((s, i) => {
      const d = original[i];
      if (d) Object.defineProperty(s, "isTTY", d);
      else Reflect.deleteProperty(s, "isTTY");
    });
    vi.restoreAllMocks();
    vi.resetModules();
    f.cleanup();
  }
});
