import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { parse, stringify } from "yaml";
const path = "catalog/sources.yaml",
  before = parse(readFileSync(path, "utf8"));
const after = [],
  changes = [];
for (const p of before) {
  const api = (suffix, query) =>
    JSON.parse(
      execFileSync("gh", ["api", "repos/" + p.repo + suffix, "--jq", query], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  try {
    const meta = api(
      "",
      "{owner:.owner.id,fork:.fork,archived:.archived,license:.license.spdx_id,name:.full_name}",
    );
    if (
      meta.owner !== p.owner ||
      meta.archived ||
      meta.fork ||
      meta.name !== p.repo
    ) {
      changes.push("Excluded " + p.repo + " (repository policy)");
      continue;
    }
    const current = api("/commits/HEAD", "{sha:.sha}").sha;
    if (!/^[0-9a-f]{40}$/.test(current)) {
      changes.push("Excluded unsupported Git object format " + p.repo);
      continue;
    }
    if (current !== p.commit)
      changes.push(
        p.repo + " " + p.commit.slice(0, 8) + " to " + current.slice(0, 8),
      );
    if (meta.license !== p.license)
      changes.push("Review license change for " + p.repo);
    after.push({
      ...p,
      license: meta.license === p.license ? p.license : null,
      commit: current,
    });
  } catch (e) {
    if (!String(e.stderr).includes("404")) throw e;
    changes.push("Excluded missing " + p.repo);
  }
}
if (changes.length) {
  writeFileSync(path, stringify(after));
  writeFileSync(
    "catalog/REPORT.md",
    "# Proposed upstream changes\n\n" +
      changes.map((s) => "- " + s).join("\n") +
      "\n",
  );
}
