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
const mode = process.argv[2];
const preview = pkg.version.includes("-preview.");
const manifest = JSON.parse(read(join(root, "manifest.json")));
if (
  (manifest.version !== pkg.version &&
    !(
      preview &&
      manifest.version === "1.0.0" &&
      (mode === "check" || mode === "preview-input")
    )) ||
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

if (mode === "check" || mode === "prepare" || mode === "preview-input") {
  if (
    new Set(db.data.core).size !== 8 ||
    db.data.core.some((id) => db.skill(id).tier !== "standard")
  )
    throw Error("Core skills must be distinct standard entries");
  for (const path of [
    "catalog.json",
    "bm25.json",
    "chunks.json",
    "vectors.f32",
  ])
    if (!files[path]) throw Error("Missing index " + path);
  if (mode === "check")
    console.log({
      filesVerified: Object.keys(files).length,
      skills: db.data.skills.length,
      tools: db.data.tools.length,
      core: db.data.core.length,
      signature: "Not checked. This command verifies local integrity only.",
    });
}
if (mode === "preview-input" && preview) {
  const entries = manifest.files.filter(
    (f: { path: string }) => !f.path.startsWith("models/"),
  );
  const input: Record<string, Uint8Array> = Object.create(null);
  for (const f of entries) input[f.path] = files[f.path];
  input["manifest.json"] = Buffer.from(
    JSON.stringify({ version: pkg.version, schema: 1, files: entries }),
  );
  atomic(process.argv[3] ?? "catalog-input.zip", Buffer.from(zipSync(input)));
  console.log("Prepared preview input", entries.length, "files");
} else if (mode === "prepare") {
  if (preview && Object.keys(files).some((name) => name.startsWith("models/")))
    throw Error("Preview must not redistribute models");
  atomic(
    join(root, "manifest.json"),
    JSON.stringify({ ...manifest, commit: git }),
  );
  atomic("dist/revision", git);
} else if (mode === "bundle") {
  if (manifest.commit !== git) throw Error("Revision mismatch");
  for (const path of ["manifest.json", "manifest.sig"])
    files[path] = readFileSync(guarded(root, path));
  if (preview) {
    const pins = Object.fromEntries(
      ["manifest.json", "manifest.sig"].map((k) => [
        k,
        sha(Buffer.from(files[k])),
      ]),
    );
    atomic("dist/verified-preview.json", JSON.stringify(pins));
  }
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
} else if (mode !== "check") throw Error("Use check, prepare or bundle");
