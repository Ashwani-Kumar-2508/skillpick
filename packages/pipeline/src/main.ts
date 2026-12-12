import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import { setTimeout as wait } from "node:timers/promises";
import { models } from "../../core/src/models";
import { license } from "../../core/src/schema";
import { read } from "../../core/src/store";
import { repoSignal } from "./security";
import { build, type Source } from "./build";
const base = resolve("catalog"),
  work = join(base, ".work"),
  args = process.argv.slice(2);
const pins = z.array(
  z.object({
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
    owner: z.number(),
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    category: z.string(),
    license: z.string().nullable(),
  }),
);
async function api(path: string) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://api.github.com/repos/" + path, {
      redirect: "manual",
      headers: process.env.GITHUB_TOKEN
        ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN }
        : {},
    });
    if (r.ok) return r.json();
    if (r.status !== 429 && r.status !== 403)
      throw Error("Unavailable upstream " + r.status);
    await wait(
      Math.min(
        60000,
        1000 * 2 ** i * Number(r.headers.get("retry-after") || 1),
      ),
    );
  }
  throw Error("GitHub rate limit. Retry later with GITHUB_TOKEN.");
}
async function ingest() {
  const sources: Source[] = [];
  for (const pin of pins.parse(parse(read(join(base, "sources.yaml"))))) {
    if (!license.safeParse(pin.license).success) continue;
    try {
      const info = await api(pin.repo);
      if (
        repoSignal(
          {
            archived: info.archived,
            owner: info.owner.id,
            created: info.created_at,
            stars: info.stargazers_count,
          },
          pin.owner,
        ) ||
        info.full_name !== pin.repo ||
        info.license?.spdx_id !== pin.license
      )
        throw Error("Repo policy");
      const pinnedLicense = await api(pin.repo + "/license?ref=" + pin.commit);
      if (
        pinnedLicense.license?.spdx_id !== pin.license ||
        pinnedLicense.encoding !== "base64"
      )
        throw Error("Unverified pinned license");
      const notice = Buffer.from(pinnedLicense.content, "base64").toString(
        "utf8",
      );
      if (!notice.trim()) throw Error("Missing attribution");
      const root = join(work, "repos", pin.repo, pin.commit);
      mkdirSync(root, { recursive: true });
      const git = (...cmd: string[]) =>
        execFileSync(
          "git",
          [
            "-c",
            "core.hooksPath=" + join(work, "disabled-hooks"),
            "-c",
            "core.symlinks=true",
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
        license: pin.license!,
        notice,
        root,
        stars: info.stargazers_count,
        last: git("log", "-1", "--format=%cI"),
      });
    } catch (e: any) {
      if (e.message.includes("rate limit")) throw e;
      console.error("Excluded upstream " + pin.repo);
    }
  }
  return sources;
}
async function main() {
  if (args[0] === "status") {
    const count = (d: string) =>
      existsSync(d)
        ? readdirSync(d).filter((n) => n.endsWith(".json")).length
        : 0;
    const check = join(work, "records.jsonl");
    console.log({
      checked: existsSync(check)
        ? read(check).split("\n").filter(Boolean).length
        : 0,
      todo: count(join(work, "evals/todo")),
      done: count(join(work, "evals/done")),
      built: existsSync(join(base, "build/manifest.json")),
    });
    return;
  }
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
  const mode =
    args[0] === "evals"
      ? args.includes("--local")
        ? "local"
        : args.includes("--template")
          ? "template"
          : undefined
      : undefined;
  if (args[0] === "evals" && !mode)
    throw Error("Specify --local or --template");
  for (const cmd of ["gitleaks", "semgrep"])
    execFileSync(cmd, [cmd === "gitleaks" ? "version" : "--version"], {
      stdio: "ignore",
      windowsHide: true,
    });
  const model = await models(join(base, "models"), resolve("dist"));
  if (!model) console.error("No usable local models. Keyword-only build.");
  try {
    const result = await build(base, await ingest(), {
      count: 1200,
      mode,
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
    if ("pending" in result)
      console.log(
        result.pending +
          " pending. Follow catalog/.work/evals/INSTRUCTIONS.md and rerun pnpm pipeline.",
      );
    else console.log("See catalog/build/REPORT.md");
  } finally {
    await model?.close();
  }
}
main().catch((e) => {
  console.error(String(e.message).slice(0, 300));
  process.exitCode = 1;
});
