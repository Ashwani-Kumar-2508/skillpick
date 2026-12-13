import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { checkoutPath } from "./clone-cache";
export function checkout(
  cache: string,
  repo: string,
  commit: string,
  url = "https://github.com/" + repo + ".git",
) {
  const root = checkoutPath(cache, repo, commit);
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

  function clean() {
    return (
      git("rev-parse", "HEAD") === commit &&
      git("write-tree") === git("rev-parse", commit + "^{tree}") &&
      !git(
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--ignore-cr-at-eol",
        "--shortstat",
        commit,
        "--",
      ) &&
      !git("ls-files", "--others", "-z")
    );
  }
  if (readdirSync(root).length) {
    let valid = false;
    try {
      valid = existsSync(join(root, ".git")) && clean();
    } catch {
      /* interrupted cache */
    }
    if (!valid) {
      const backup = root + ".modified-" + randomUUID();
      renameSync(root, backup);
      console.error(
        "Re-cloning " + repo + ". Previous checkout saved at " + backup,
      );
      checkoutPath(cache, repo, commit);
    }
  }
  if (!existsSync(join(root, ".git"))) {
    git("init");
    git("config", "core.autocrlf", "false");
    git("config", "core.longpaths", "true");
    git("fetch", "--no-tags", "--depth=1", url, commit);
    git("checkout", "--detach", commit);
    if (!clean()) throw Error("Fresh checkout differs from pinned tree");
  }
  return { root, last: git("log", "-1", "--format=%cI") };
}
