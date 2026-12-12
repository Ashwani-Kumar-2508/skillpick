import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parse, stringify } from "yaml";
const seeds = {};
for (const { category, repo } of parse(
  readFileSync("catalog/sources.yaml", "utf8"),
))
  (seeds[category] ??= []).push(repo);
const rows = [];
function api(path, filter) {
  return JSON.parse(
    execFileSync("gh", ["api", "repos/" + path, "--jq", filter], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
}
for (const [category, names] of Object.entries(seeds))
  for (const repo of names)
    try {
      const meta = api(
        repo,
        "{repo:.full_name,owner:.owner.id,license:.license.spdx_id,archived:.archived,fork:.fork}",
      );
      if (
        meta.fork ||
        meta.archived ||
        meta.repo.toLowerCase() !== repo.toLowerCase()
      )
        throw Error("redirect");
      const commit = api(repo + "/commits/HEAD", "{sha:.sha}").sha;
      if (!/^[0-9a-f]{40}$/.test(commit))
        throw Error("Unsupported Git object format");
      delete meta.fork;
      rows.push({ ...meta, category, commit });
    } catch {
      console.log("unresolved", repo);
    }
writeFileSync("catalog/sources.yaml", stringify(rows));
console.log(rows.length, "pins");
