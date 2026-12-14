import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const root = mkdtempSync(join(tmpdir(), "skillpick-pack-"));
const env = { ...process.env, HOME: root, USERPROFILE: root };
const npm = (args, cwd) =>
  execFileSync("npm", args, {
    cwd,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
function bytes(path) {
  return readdirSync(path, { withFileTypes: true }).reduce((sum, f) => {
    const child = join(path, f.name);
    return (
      sum +
      (f.isDirectory() ? bytes(child) : f.isFile() ? statSync(child).size : 0)
    );
  }, 0);
}

try {
  // Keep the archive separate from the installation being measured.
  const [pkg] = JSON.parse(
    npm(
      [
        "pack",
        "--json",
        "--pack-destination",
        process.platform === "win32" ? '"' + root + '"' : root,
      ],
      process.cwd(),
    ),
  );
  assert.match(pkg.filename, /^[a-zA-Z0-9._-]+\.tgz$/);
  npm(
    [
      "install",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
      "./" + pkg.filename,
    ],
    root,
  );
  npm(["audit", "--omit=dev", "--audit-level=high"], root);
  const modules = join(root, "node_modules");
  const dist = join(modules, "@piyush01singh/skillpick/dist");
  const node = (args, cwd) =>
    execFileSync(process.execPath, args, { cwd, env, encoding: "utf8" });
  assert.equal(
    node(["cli.js", "--version"], dist).trim(),
    JSON.parse(readFileSync("package.json")).version,
  );
  node(
    [
      "--input-type=module",
      "-e",
      "await import('./cpu.mjs');await import('./wasm.mjs')",
    ],
    dist,
  );
  const installed = bytes(modules);
  const runtime = bytes(join(root, ".skillpick", "runtime"));
  console.log({
    installedMiB: installed / 1048576,
    expandedMiB: runtime / 1048576,
    totalMiB: (installed + runtime) / 1048576,
  });
  assert.ok(
    installed + runtime < 150 * 1048576,
    "Installed footprint including host binary cache exceeds 150 MiB",
  );
  if (process.argv.includes("--catalog")) {
    const probe = resolve("scripts/package-search.mjs");
    node([probe, dist, resolve("catalog/build")], root)
      .trim()
      .split("\n")
      .forEach((x) => console.log(x));
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
