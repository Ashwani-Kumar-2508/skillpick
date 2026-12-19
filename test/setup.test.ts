import { it, expect, vi, afterEach } from "vitest";
import { execa } from "execa";
import { resolve, join } from "node:path";
import { existsSync, rmSync } from "node:fs";
import { fake } from "./fixtures/home";
import { downloadFile } from "../packages/cli/src/download";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("retries a timeout and rate limit with bounded waits", async () => {
  const get = vi
    .fn()
    .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "retry-after": "2" } }),
    )
    .mockResolvedValueOnce(new Response("abc"));
  vi.stubGlobal("fetch", get);
  const pause = vi.fn(async (_ms: number) => {});
  expect(
    (await downloadFile("url", "test", 3, pause, () => 0)).toString(),
  ).toBe("abc");
  expect(pause.mock.calls).toEqual([[500], [2000]]);
});
it("retries a truncated identity transfer with jitter, ignoring compressed wire lengths", async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(
      new Response("a", { headers: { "content-length": "3" } }),
    )
    .mockResolvedValueOnce(
      new Response("abc", {
        headers: { "content-length": "23", "content-encoding": "gzip" },
      }),
    );
  vi.stubGlobal("fetch", get);
  const pause = vi.fn(async (_ms: number) => {});
  expect(
    (await downloadFile("url", "test", 3, pause, () => 0.5)).toString(),
  ).toBe("abc");
  expect(pause.mock.calls).toEqual([[625]]);
});
it("stops after three network failures", async () => {
  const get = vi.fn().mockRejectedValue(Error("offline"));
  vi.stubGlobal("fetch", get);
  await expect(downloadFile("url", "test", 3, async () => {})).rejects.toThrow(
    /3 attempts/,
  );
  expect(get).toHaveBeenCalledTimes(3);
});
it.each([404, 200])("does not retry a permanent error (%i)", async (status) => {
  const get = vi.fn().mockResolvedValue(new Response("long", { status }));
  vi.stubGlobal("fetch", get);
  await expect(downloadFile("url", "test", 3)).rejects.toThrow(/404|Oversized/);
  expect(get).toHaveBeenCalledTimes(1);
});
it("reuses a catalog offline, connects only selected agents and guides first run", async () => {
  const f = fake();
  const run = (...args: string[]) =>
    execa(process.execPath, [resolve("dist/cli.js"), ...args], {
      env: f.env,
      cwd: f.dir,
      reject: false,
    });
  try {
    const result = await run("setup", "--light", "--json");
    expect(JSON.parse(result.stdout)).toMatchObject({
      agents: [],
      models: false,
      skills: 30,
      example: { engine: "keyword-only" },
    });
    expect(existsSync(join(f.home, "installed.json"))).toBe(false);
    const selected = await run(
      "setup",
      "--light",
      "--agent",
      "codex",
      "cursor",
      "--json",
    );
    expect(JSON.parse(selected.stdout).agents).toEqual(["codex", "cursor"]);
    rmSync(join(f.home, "current"));
    expect((await run("doctor")).stderr).toContain("skillpick update");
    expect(JSON.parse((await run("doctor", "--json")).stderr).error).toContain(
      "ENOENT",
    );
  } finally {
    f.cleanup();
  }
}, 30000);
