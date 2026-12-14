import { check as checkEvals, exchange, status } from "./exchange";
import { productionPreflight, disk, preflight } from "./preflight";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { checkout } from "./checkout";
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
      const { root, last } = checkout(cache, pin.repo, pin.commit);
      sources.push({
        ...pin,
        license: pin.license || "Unknown",
        forceLink: !notice,
        notice,
        root,
        stars: pin.stars,
        last,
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
  if (args[0] === "evals" && args[1] === "--check" && args.length === 2) {
    if (checkEvals(dir).invalid) process.exitCode = 1;
    return;
  }
  if (args[0] === "status" || args[0] === "evals") {
    const progress =
      args[0] === "evals" ? await exchange(dir, args.slice(1)) : status(dir);
    const check = join(work, "tier-records.jsonl");
    const snapshot = join(work, "progress.json");
    console.log(
      JSON.stringify(
        {
          checked: existsSync(check)
            ? read(check).split("\n").filter(Boolean).length
            : 0,
          ...progress,
          lastProgress: existsSync(snapshot)
            ? JSON.parse(read(snapshot))
            : undefined,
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
