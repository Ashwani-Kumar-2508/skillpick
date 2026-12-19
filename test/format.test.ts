import { expect, it } from "vitest";
import { formatSearch } from "../packages/cli/src/format";
import { fake } from "./fixtures/home";
import { execa } from "execa";
import { resolve } from "node:path";

it("retains reasons, link and safety information without terminal controls", () => {
  const text = formatSearch({
    engine: "hybrid",
    results: [
      {
        id: "owner/project/demo",
        name: "demo",
        order: 1,
        tier: "link-only",
        link_only: true,
        why: "Matches tests",
        has_scripts: true,
        light: true,
        confidence: 0.7,
        warning: "\x1b[31mReview files\x1b[0m",
      },
    ],
  });
  for (const part of [
    "Matches tests",
    "Link only",
    "Contains scripts",
    "Lightweight",
    "Warning: Review files",
    "hybrid",
  ])
    expect(text).toContain(part);
  expect(text).not.toContain("\x1b");
  expect(
    formatSearch({ engine: "keyword-only", results: [], tip: "Requires Bash" }),
  ).toContain("Requires Bash");
});

it("leaves default output intact and gives JSON precedence", async () => {
  const f = fake();
  const run = async (...flags: string[]) =>
    (
      await execa(
        process.execPath,
        [resolve("dist/cli.js"), "search", "keyword1", ...flags],
        { cwd: f.dir, env: f.env },
      )
    ).stdout;
  try {
    expect(await run("--human")).toContain("1. item-1");
    expect(await run("--human", "--", "--json")).toContain("Local search");
    expect(JSON.parse(await run("--human", "--json"))).toEqual(
      JSON.parse(await run()),
    );
  } finally {
    f.cleanup();
  }
});
