import { expect, it } from "vitest";
import { preflight } from "../packages/pipeline/src/preflight";
import { spawnSync } from "node:child_process";
it.each(["semgrep", "gitleaks"])("requires %s before ingestion", (name) => {
  expect(() => preflight((x) => x !== name)).toThrow(
    new RegExp(name + ".*install", "i"),
  );
});
it("stops at the first unavailable scanner before ingestion", () => {
  const p = spawnSync(
    process.execPath,
    ["--import", "tsx", "packages/pipeline/src/main.ts", "preflight"],
    {
      env: { ...process.env, GITHUB_TOKEN: "fixture", PATH: "" },
      encoding: "utf8",
    },
  );
  expect(p.status).toBe(1);
  expect(p.stderr).toMatch(/Semgrep.*PATH/);
  expect(p.stderr).not.toContain("Gitleaks");
});
it("probes both scanner CLIs", () => {
  const calls: string[] = [];
  preflight((cmd, args) => {
    calls.push([cmd, ...args].join(" "));
    return true;
  });
  expect(calls).toEqual([
    "semgrep --disable-version-check --version",
    "gitleaks version",
  ]);
});
it("keeps 80 unique tools and distinguishes Git, GitHub and remote integrations", async () => {
  const { parse } = await import("yaml");
  const { read } = await import("../packages/core/src/store");
  const { cards } = await import("../packages/server/src/server");
  const list = parse(read("catalog/tools.yaml"));
  expect(new Set(list.map((x: any) => x.id)).size).toBe(80);
  expect(cards(list, "GitHub").map((t) => t.name)).toEqual(["GitHub"]);
  expect(cards(list, "EGM")[0].already_installed).toBe("Verify in the host");
  expect(cards(list, "Google Drive")[0].needs_account).toBe(true);
  expect(cards(list, "Linear")[0].setup.codex).toContain("readonly");
});
