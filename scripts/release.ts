import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { zipSync } from "fflate";
import { Store, atomic, guarded, read } from "../packages/core/src/store";
import { sha } from "../packages/core/src/router";
import { file } from "../packages/core/src/schema";
const root = resolve("catalog/build"),
  pkg = JSON.parse(read("package.json"));
const git = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const manifest = JSON.parse(read(join(root, "manifest.json")));
if (
  manifest.version !== pkg.version ||
  manifest.schema !== 1 ||
  (process.env.GITHUB_REF_NAME &&
    process.env.GITHUB_REF_NAME !== "v" + pkg.version)
)
  throw Error("Version mismatch");
const files: Record<string, Uint8Array> = Object.create(null);
for (const f of file.array().parse(manifest.files)) {
  const b = readFileSync(guarded(root, f.path));
  if (sha(b) !== f.sha256 || b.length !== f.bytes || files[f.path])
    throw Error("Invalid release manifest");
  files[f.path] = b;
}
const db = new Store(root);
if (
  db.data.skills.length !== 1200 ||
  db.data.tools.length !== 80 ||
  db.data.core.length !== 8
)
  throw Error("Catalog incomplete");
for (const s of db.data.skills)
  for (const f of s.files) {
    if (s.tier === "excluded") throw Error("Excluded skill in release");
    const p = "skills/" + s.id + "/" + f.path;
    if (s.tier === "link-only" || s.link_only) {
      if (files[p]) throw Error("Linked file in release");
      continue;
    }
    if (!files[p] || sha(Buffer.from(files[p])) !== f.sha256)
      throw Error("Invalid mirror");
  }
const mode = process.argv[2];
if (mode === "prepare") {
  atomic(
    join(root, "manifest.json"),
    JSON.stringify({ ...manifest, commit: git }),
  );
  atomic("dist/revision", git);
} else if (mode === "bundle") {
  if (manifest.commit !== git) throw Error("Revision mismatch");
  for (const path of ["manifest.json", "manifest.sig"])
    files[path] = readFileSync(guarded(root, path));
  atomic("offline.zip", Buffer.from(zipSync(files)));
  atomic(
    "index.zip",
    Buffer.from(
      zipSync(
        Object.fromEntries(
          Object.entries(files).filter(
            ([p]) => !p.startsWith("models/") && !p.startsWith("skills/"),
          ),
        ),
      ),
    ),
  );
} else throw Error("Use prepare or bundle");
