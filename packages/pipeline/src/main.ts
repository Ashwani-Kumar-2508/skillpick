import { exchange, status } from "./exchange";
import { productionPreflight, disk, preflight } from "./preflight";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { checkoutPath } from "./clone-cache";
import { explain, type Pin } from "./sources";
import { z } from "zod";
import { api } from "./github";
import { prepareModels } from "./model-cache";

import { read } from "../../core/src/store";

import { build, type Source } from "./build";
const base = resolve("catalog"),
  work = join(base, ".work"),
  args = process.argv.slice(2);
async function ingest(pins: Pin[], cache: string) {
  const sources: Source[] = [];
  for (const pin of pins) {
    try {
      let notice = "";
      if (pin.license)
        try {
          const pinned = await api(pin.repo + "/license?ref=" + pin.commit);
          if (
            pinned.license?.spdx_id === pin.license &&
            pinned.encoding === "base64"
          )
            notice = Buffer.from(pinned.content, "base64")
              .toString("utf8")
              .trim();
        } catch (e) {
          if (/GITHUB_TOKEN|rate limit/i.test(explain(e))) throw e;
        }
      const root = checkoutPath(cache, pin.repo, pin.commit);
      const git = (...cmd: string[]) =>
        execFileSync(
          "git",
          [
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.symlinks=true",
            "-c",
            "core.longpaths=true",
            "-c",
            "core.autocrlf=false",
            "-C",
            root,
            ...cmd,
          ],
          {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            env: {
              ...process.env,
              GIT_TERMINAL_PROMPT: "0",
              GIT_CONFIG_NOSYSTEM: "1",
              GIT_CONFIG_GLOBAL: "/dev/null",
              GIT_CONFIG_COUNT: "0",
              GIT_CONFIG_PARAMETERS: undefined,
              GIT_LFS_SKIP_SMUDGE: "1",
              GITHUB_TOKEN: "",
            },
          },
        ).trim();
      if (!existsSync(join(root, ".git"))) {
        git("init");
      }
      if (!existsSync(join(root, ".git", "shallow")))
        git(
          "fetch",
          "--no-tags",
          "--depth=1",
          "https://github.com/" + pin.repo + ".git",
          pin.commit,
        );
      git("checkout", "--detach", pin.commit);
      if (
        git("rev-parse", "HEAD") !== pin.commit ||
        git("status", "--porcelain", "--ignored")
      )
        throw Error("Modified checkout");
      sources.push({
        ...pin,
        license: pin.license || "Unknown",
        forceLink: !notice,
        notice,
        root,
        stars: pin.stars,
        last: git("log", "-1", "--format=%cI"),
      });
    } catch (e: any) {
      if (/GITHUB_TOKEN|rate limit/i.test(e.message))
        throw Error("catalog/sources.yaml [" + pin.repo + "] " + explain(e));
      console.error(
        "Excluded catalog/sources.yaml [" + pin.repo + "] " + explain(e),
      );
    }
  }
  return sources;
}
async function main() {
  if (args.includes("--dry-run")) {
    if (args.some((a) => !["--dry-run", "--allow-short"].includes(a)))
      throw Error("Use pnpm pipeline --dry-run alone or with --allow-short.");
    preflight();
    const { dryRun } = await import("./fixture");
    console.log(
      JSON.stringify(await dryRun(undefined, args.includes("--allow-short"))),
    );
    return;
  }
  const dir = join(work, "evals");
  if (args[0] === "status" || args[0] === "evals") {
    const progress =
      args[0] === "evals" ? await exchange(dir, args.slice(1)) : status(dir);
    const check = join(work, "tier-records.jsonl");
    console.log(
      JSON.stringify(
        {
          checked: existsSync(check)
            ? read(check).split("\n").filter(Boolean).length
            : 0,
          ...progress,
          built: existsSync(join(base, "build/manifest.json")),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (args[0] === "models") {
    if (args.length !== 1)
      throw Error("Use pnpm pipeline models without other options.");
    disk(base, console.error, undefined, 128);
    const model = await prepareModels(base);
    await model.close();
    return;
  }
  const allowShort = args.includes("--allow-short");
  if (allowShort) args.splice(args.indexOf("--allow-short"), 1);
  const keywordOnly = args.includes("--keyword-only");
  if (keywordOnly) args.splice(args.indexOf("--keyword-only"), 1);
  if (
    args.length &&
    !(args[0] === "preflight" && args.length === 1) &&
    !(args[0] === "--from" && args.length === 2)
  )
    throw Error(
      "Expected models, preflight, status, evals, --dry-run, --allow-short, --keyword-only or --from <stage>.",
    );
  const from = args.includes("--from")
    ? z
        .enum([
          "ingest",
          "validate",
          "license",
          "security",
          "dedupe",
          "compat",
          "shortlist",
          "evals",
          "self-test",
          "select",
          "embed",
          "index",
          "manifest",
        ])
        .parse(args[args.indexOf("--from") + 1])
    : undefined;
  const { pins, model, cache } = await productionPreflight(base, keywordOnly);
  try {
    if (args[0] === "preflight") return;
    const result = await build(base, await ingest(pins, cache), {
      keywordOnly,
      count: 1200,
      allowShort,
      model,
      refresh:
        !!from &&
        [
          "ingest",
          "validate",
          "license",
          "security",
          "dedupe",
          "compat",
          "shortlist",
        ].includes(from),
    });
    if ("shortfall" in result) return;
    if ("pending" in result)
      console.log(
        result.pending +
          " pending. Use Antigravity with catalog/.work/evals/INSTRUCTIONS.md, then pnpm pipeline --from evals.",
      );
    else console.log("See catalog/build/REPORT.md");
  } finally {
    await model?.close();
  }
}
main().catch((e) => {
  console.error(explain(e));
  process.exitCode = 1;
});
