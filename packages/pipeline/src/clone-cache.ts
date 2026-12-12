import { existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export function existingParent(path: string) {
  while (!existsSync(path)) {
    const parent = dirname(path);
    if (parent === path) throw Error("Clone cache volume is unavailable");
    path = parent;
  }
  return path;
}
function contains(base: string, path: string) {
  const rel = relative(base, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}
export function cloneCache(
  workspace = process.cwd(),
  configured = process.env.SKILLPICK_REPOS_DIR ||
    join(homedir(), ".skillpick-pipeline", "repos"),
) {
  const invalid = () =>
    Error(
      "Set SKILLPICK_REPOS_DIR to a dedicated absolute directory outside the skillpick checkout.",
    );
  if (!isAbsolute(configured)) throw invalid();
  const path = resolve(configured),
    root = resolve(workspace);
  const ancestor = existingParent(path);
  const physical = resolve(
    realpathSync.native(ancestor),
    relative(ancestor, path),
  );
  const overlaps = (a: string, b: string) => contains(a, b) || contains(b, a);
  if (overlaps(root, path) || overlaps(realpathSync.native(root), physical))
    throw invalid();
  return physical;
}
export function checkoutPath(cache: string, repo: string, commit: string) {
  const [owner, name] = repo.split("/");
  if (
    !/^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(repo) ||
    !/^([a-f0-9]{40})$/.test(commit)
  )
    throw Error("Invalid checkout identity");
  let path = cloneCache(process.cwd(), cache);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  for (const part of [owner, name, commit, name]) {
    path = join(path, part);
    if (!existsSync(path)) mkdirSync(path, { mode: 0o700 });
    if (!lstatSync(path).isDirectory())
      throw Error("Unsafe checkout directory");
  }
  const git = join(path, ".git");
  if (existsSync(git) && !lstatSync(git).isDirectory())
    throw Error("Unsafe Git directory");
  return path;
}
