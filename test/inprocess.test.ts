import { it, expect, vi } from "vitest";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { z } from "zod";
import { join, resolve } from "node:path";
import { fake } from "./fixtures/home";
import { copyFileSync, mkdirSync } from "node:fs";
import { agents } from "../packages/core/src/schema";
it("runs commands and serves SDK requests in an isolated home", async () => {
  const f = fake();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const cwd = vi.spyOn(process, "cwd").mockReturnValue(f.dir);
  vi.resetModules();
  vi.doMock("node:os", async () => ({
    ...(await vi.importActual("node:os")),
    homedir: () => f.dir,
  }));
  vi.doMock("../packages/core/src/store", async () => ({
    ...(await vi.importActual("../packages/core/src/store")),
    home: f.home,
    dist: join(f.dir, "dist"),
  }));
  try {
    mkdirSync(join(f.dir, "router-skill"));
    cwd.mockRestore();
    copyFileSync(
      resolve("router-skill/SKILL.md"),
      join(f.dir, "router-skill/SKILL.md"),
    );
    const { run } = await import("../packages/cli/src/cli");
    const { serve } = await import("../packages/server/src/server");
    const { home, Store } = await import("../packages/core/src/store");
    const { adapter } = await import("../packages/cli/src/adapters");
    expect(home).toBe(f.home);
    expect(adapter("cursor").mcpConfig()).toBe(join(f.dir, ".cursor/mcp.json"));
    vi.spyOn(process, "cwd").mockReturnValue(f.dir);
    for (const options of [
      ["install", "--agent", ...agents, "--yes"],
      ["doctor", "--fix"],
      ["version"],
      ["init"],
      ["pin", "item-1"],
      ["off", "item-1"],
      ["unpin", "item-1"],
      ["list"],
      ["use", "item-2"],
      ["export", "item-2"],
      ["tools"],
      ["search", "keyword1"],
      ["cache", "size"],
      ["cache", "clear"],
      ["telemetry", "on"],
      ["telemetry", "show"],
      ["telemetry", "off"],
      ["telemetry", "status"],
    ])
      await run(options);
    await run(["search", "keyword1", "--human", "--json"]);
    expect(JSON.parse(log.mock.calls.at(-1)![0]).results[0].name).toBe(
      "item-1",
    );
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("{}"))
      .mockResolvedValue(new Response(null, { status: 404 }));
    await run(["update", "--check"]);
    await expect(run(["update"])).rejects.toThrow("download");
    network.mockRestore();
    for (const args of [
      ["cache", "invalid"],
      ["telemetry", "invalid"],
      ["export", "item-2", "--format", "invalid"],
      ["use", "missing"],
    ])
      await expect(run(args)).rejects.toThrow();
    const [left, right] = InMemoryTransport.createLinkedPair();
    const server = await serve(right);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(left);
    expect((await client.listTools()).tools).toHaveLength(5);
    const list = await client.request(
      { method: "skills/list", params: {} },
      z.object({ skills: z.array(z.object({ uri: z.string() })) }),
    );
    const uri = list.skills[0].uri;
    await client.request(
      { method: "skills/get", params: { uri } },
      z.object({ skill: z.unknown() }),
    );
    await client.readResource({ uri });
    await client.listResources();
    await expect(
      client.readResource({ uri: "missing://skill" }),
    ).rejects.toThrow();
    const load = vi
      .spyOn(Store.prototype, "router")
      .mockRejectedValueOnce(Error("unavailable"));
    const find = () =>
      client.callTool({ name: "find_skills", arguments: { task: "keyword0" } });
    expect((await find()).isError).toBe(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      expect((await find()).isError).toBeFalsy();
      expect((await find()).isError).toBeFalsy();
      expect(load).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(600000);
      expect((await find()).isError).toBeFalsy();
      expect(load).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
      load.mockRestore();
    }

    const id = "test/repo/item-0";
    for (const [name, args] of Object.entries({
      find_skills: { task: "keyword0" },
      load_skill: { id },
      read_skill_file: { id, path: "SKILL.md" },
      suggest_tools: { topic: "tokens" },
      skill_feedback: { id, outcome: "helped" },
    }))
      expect(
        (await client.callTool({ name, arguments: args })).isError,
      ).toBeFalsy();
    expect(
      (await client.callTool({ name: "find_skills", arguments: {} })).isError,
    ).toBe(true);
    await client.close();
    await server.close();
    await run(["uninstall"]);
    await run(["install", "--dry-run", "--agent", "cursor"]);
    expect(log).toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    f.cleanup();
  }
});
