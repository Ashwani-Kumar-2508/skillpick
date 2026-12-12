import { isScalar, parseDocument } from "yaml";
import { z } from "zod";
import { join } from "node:path";
import { license } from "../../core/src/schema";
import { read, atomic } from "../../core/src/store";
import { repoSignal } from "./security";
import { api } from "./github";
const full = /^[a-f0-9]{40}$/i;
const spec = z.object({
  repo: z
    .string()
    .regex(/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/, "expected owner/repository"),
  owner: z.number().int().positive(),
  category: z.string().trim().min(1),
  license: z.string().nullable(),
  archived: z.boolean().optional(),
  commit: z
    .string()
    .trim()
    .min(1, "provide a branch, tag or commit")
    .max(255)
    .refine(
      (s) => !/[\s\x00-\x1f]/.test(s) && ![".", ".."].includes(s),
      "invalid Git reference",
    ),
});
export type Pin = z.infer<typeof spec> & { stars: number };
export function explain(err: unknown) {
  if (err instanceof z.ZodError)
    return err.issues
      .map(
        (i) =>
          (i.path.join(".") || "record") +
          " " +
          (i.message === "Invalid" ? "has an invalid format" : i.message),
      )
      .join(", ");
  return err instanceof Error ? err.message.split("\n")[0] : "invalid data";
}
async function github(repo: string, ref: string) {
  const info = await api(repo);
  if (info.private || (info.visibility && info.visibility !== "public"))
    throw Error("private repository");
  const sha = await api(
    repo + "/commits/" + encodeURIComponent(ref),
    undefined,
    true,
  );
  return { info, sha };
}
export async function loadSources(
  base: string,
  lookup = github,
  warn = (message: string) => console.error(message),
) {
  const path = join(base, "sources.yaml");
  let raw: string;
  try {
    raw = read(path);
  } catch {
    throw Error(
      path +
        " [source list] cannot read file. Check its location and permissions.",
    );
  }
  const doc = parseDocument(raw, { schema: "core" });
  if (doc.errors.length) {
    const error = doc.errors[0],
      line = error.linePos?.[0]?.line;
    const repo = raw
      .slice(0, error.pos[0])
      .match(/\brepo:\s*([\w./-]+)/g)
      ?.at(-1);
    throw Error(
      path +
        " [" +
        (repo || "source list") +
        "] invalid YAML near line " +
        line +
        " (" +
        error.code +
        ")",
    );
  }
  let rows: unknown;
  try {
    rows = doc.toJS({ maxAliasCount: 0 });
  } catch {
    throw Error(path + " [source list] use plain YAML without aliases.");
  }
  if (!Array.isArray(rows))
    throw Error(path + " [source list] expected a YAML list of repositories.");
  const accepted: Pin[] = [],
    edits: { start: number; end: number; sha: string; repo: string }[] = [];
  for (const [i, entry] of rows.entries()) {
    const label =
      path +
      " [" +
      (typeof entry?.repo === "string"
        ? entry.repo.replace(/[\r\n]/g, " ")
        : "unnamed repo") +
      ", entry " +
      i +
      "]";
    const exclude = (reason: string) =>
      warn("Excluded " + label + " " + reason);
    const scalar = doc.getIn([i, "commit"], true);
    if (
      typeof entry?.commit === "number" &&
      isScalar(scalar) &&
      scalar.source &&
      /^\d+$/.test(scalar.source)
    )
      entry.commit = scalar.source;
    const parsed = spec.safeParse(entry);
    if (!parsed.success) {
      exclude(explain(parsed.error));
      continue;
    }
    const pin = parsed.data;
    if (pin.archived) {
      exclude("archived repository");
      continue;
    }
    if (!license.safeParse(pin.license).success) {
      exclude("license is missing or not on the allow-list");
      continue;
    }
    if (/^[a-f0-9]{64}$/i.test(pin.commit)) {
      exclude(
        "unsupported 64-character Git object ID. A 40-character SHA is required.",
      );
      continue;
    }
    try {
      const { info, sha } = await lookup(pin.repo, pin.commit);
      if (
        info.private ||
        info.full_name !== pin.repo ||
        repoSignal(
          {
            archived: info.archived,
            owner: info.owner.id,
            created: info.created_at,
            stars: info.stargazers_count,
          },
          pin.owner,
        ) ||
        info.license?.spdx_id !== pin.license
      ) {
        exclude(
          "repository visibility, identity, activity or license check failed",
        );
        continue;
      }
      if (typeof sha !== "string" || !full.test(sha)) {
        exclude("GitHub did not return a full 40-character commit SHA");
        continue;
      }
      const commit = sha.toLowerCase();
      if (full.test(pin.commit) && commit !== pin.commit.toLowerCase()) {
        exclude("GitHub returned a different commit for the pinned SHA");
        continue;
      }
      if (commit !== entry.commit) {
        if (!isScalar(scalar) || !scalar.range) {
          exclude("commit must be a plain branch, tag or SHA");
          continue;
        }
        edits.push({
          start: scalar.range[0],
          end: scalar.range[1],
          sha: commit,
          repo: pin.repo,
        });
      }
      accepted.push({ ...pin, commit, stars: info.stargazers_count });
    } catch (error) {
      const reason = explain(error);
      if (/GITHUB_TOKEN|rate limit/i.test(reason))
        throw Error(label + " " + reason);
      exclude(
        "unable to resolve " +
          pin.commit +
          " on GitHub (" +
          reason +
          "). Check repository access and spelling.",
      );
    }
  }
  if (!accepted.length)
    throw Error(
      path +
        " [source list] no eligible repositories remain. Check the warnings above.",
    );
  if (edits.length) {
    let updated = raw;
    for (const edit of edits.reverse())
      updated =
        updated.slice(0, edit.start) +
        JSON.stringify(edit.sha) +
        updated.slice(edit.end);
    const label = path + " [" + edits.map((e) => e.repo).join(", ") + "]";
    if (read(path) !== raw)
      throw Error(label + " changed during resolution. Retry preflight.");
    try {
      atomic(path, updated);
    } catch {
      throw Error(
        label +
          " could not save resolved commits. Check disk space and write permissions.",
      );
    }
  }
  return accepted;
}
