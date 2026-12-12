import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir, homedir } from "node:os";
import { it, expect, vi } from "vitest";
import { parse } from "yaml";
import config from "../vitest.config";
import { ESLint } from "eslint";
import { getFileInfo } from "prettier";
import { checkoutPath, cloneCache } from "../packages/pipeline/src/clone-cache";

const read = (p: string) => readFileSync(p, "utf8");
const blocked = [
  "catalog/.work",
  "catalog/build",
  "catalog/build.tmp",
  "catalog/models",
  "**/.skillpick-pipeline",
  "**/repos",
  "**/pinned-repos",
  "**/clones",
  "**/.cache",
  "**/cache",
];
const globs = blocked.map((x) => x + "/**");
const probes = [
  "catalog/.work/repos/vendor/pkg",
  "catalog/.work/evals/done",
  "catalog/.work/pinned-repos/user/repo",
  ".skillpick-pipeline/repos",
  "packages/core/cache",
  "test/clones",
];
it("limits Vitest discovery, coverage, TypeScript and workspace roots to trusted sources", () => {
  const test = config.test!;
  expect(test.include).toEqual(["test/**/*.test.ts"]);
  expect(test.exclude).toEqual(expect.arrayContaining(globs));
  if (!test.coverage || !("include" in test.coverage))
    throw Error("Missing coverage roots");
  expect(test.coverage.include).toEqual([
    "packages/{core,cli,server}/src/**/*.ts",
  ]);
  expect(test.coverage?.exclude).toEqual(expect.arrayContaining(globs));
  const ts = JSON.parse(read("tsconfig.json"));
  expect(ts.include).toEqual([
    "packages",
    "test",
    "benchmarks",
    "scripts/*.ts",
    "vitest.config.ts",
  ]);
  expect(ts.files).toBeUndefined();
  expect(ts.exclude).toEqual(expect.arrayContaining(globs));
  expect(parse(read("pnpm-workspace.yaml")).packages).toEqual([
    "packages/cli",
    "packages/core",
    "packages/pipeline",
    "packages/server",
    "packages/telemetry-worker",
    ...globs.map((x) => "!" + x),
  ]);
});
it("ignores untrusted paths in ESLint, Prettier, Git and the repository Semgrep scan", async () => {
  const lint = new ESLint();
  for (const dir of probes) {
    const file = dir + "/sentinel.test.ts";
    expect(await lint.isPathIgnored(file), file).toBe(true);
    expect(
      (await getFileInfo(file, { ignorePath: ".prettierignore" })).ignored,
      file,
    ).toBe(true);
  }
  for (const name of [".gitignore", ".prettierignore", ".semgrepignore"]) {
    const rules = read(name).split(/\r?\n/);
    expect(rules).toEqual(expect.arrayContaining(blocked.map((x) => x + "/")));
    expect(rules.some((x) => x.startsWith("!"))).toBe(false);
  }
  const git = (...args: string[]) =>
    execFileSync("git", args, { encoding: "utf8" }).trim().replaceAll("\r", "");
  expect(git("ls-files", "--", "catalog/.work")).toBe("");
  const paths = probes.map((x) => x + "/sentinel.test.ts");
  expect(git("check-ignore", "--no-index", "--", ...paths).split("\n")).toEqual(
    paths,
  );
  const scripts = JSON.parse(read("package.json")).scripts;
  expect(scripts).toMatchObject({
    test: "pnpm build && vitest run --reporter=dot",
    coverage: "vitest run --coverage",
    lint: "eslint packages test",
    typecheck: "tsc --noEmit",
  });
  expect(scripts["scan:source"]).toBe(
    "semgrep scan --metrics=off --disable-version-check --config catalog/semgrep.yaml packages scripts test benchmarks",
  );
});
it("rejects overlapping cache paths and junctions before checkout", () => {
  const base = mkdtempSync(join(tmpdir(), "skillpick-isolation-"));
  try {
    const workspace = join(base, "workspace"),
      external = join(base, "outside");
    mkdirSync(workspace);
    mkdirSync(external);
    vi.stubEnv("SKILLPICK_REPOS_DIR", undefined);
    expect(cloneCache(workspace)).toBe(
      cloneCache(workspace, join(homedir(), ".skillpick-pipeline", "repos")),
    );
    vi.stubEnv("SKILLPICK_REPOS_DIR", external);
    const cache = cloneCache(workspace);
    expect(checkoutPath(cache, "owner/repo", "a".repeat(40))).toBe(
      join(cache, "owner/repo", "a".repeat(40), "repo"),
    );
    symlinkSync(workspace, join(external, "alias"), "junction");
    for (const path of [
      base,
      workspace,
      "relative",
      join(workspace, "catalog/.work"),
      join(external, "alias/repos"),
    ])
      expect(() => cloneCache(workspace, path)).toThrow("SKILLPICK_REPOS_DIR");
    expect(() => checkoutPath(cache, "alias/bad", "b".repeat(40))).toThrow(
      "Unsafe checkout",
    );
  } finally {
    vi.unstubAllEnvs();
    rmSync(base, { recursive: true, force: true });
  }
});
