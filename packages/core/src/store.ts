import * as fs from "node:fs";
import { join, resolve, dirname } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { catalog, lock, safePart, type SkillRecord } from "./schema";
import { sha, Router, options } from "./router";
import MiniSearch from "minisearch";
import { models } from "./models";
import { fileURLToPath } from "node:url";
export const home = join(homedir(), ".skillpick");
export const dist = dirname(fileURLToPath(import.meta.url));
export function atomic(p: string, data: string | Buffer) {
  fs.mkdirSync(dirname(p), { recursive: true });
  const tmp = p + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    for (let n = 0; ; n++)
      try {
        fs.renameSync(tmp, p);
        break;
      } catch (e: any) {
        if (n >= 5 || !["EBUSY", "EPERM"].includes(e.code)) throw e;
        Atomics.wait(
          new Int32Array(new SharedArrayBuffer(4)),
          0,
          0,
          40 * 2 ** n,
        );
      }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
export function read(p: string) {
  return fs.readFileSync(p, "utf8");
}
export function current() {
  return join(
    home,
    "versions",
    safePart.parse(read(join(home, "current")).trim()),
  );
}
export function project(cwd = process.cwd()) {
  const p = join(cwd, ".skillpick.lock");
  return lock.parse(fs.existsSync(p) ? JSON.parse(read(p)) : {});
}
export function guarded(root: string, rel: string) {
  if (/[\\:%\x00-\x1f]/.test(rel)) throw Error("Invalid path");
  let p = resolve(root);
  for (const part of rel.split("/")) {
    if (
      !part ||
      /[. ]$/.test(part) ||
      /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)
    )
      throw Error("Invalid path");
    p = join(p, part);
    if (fs.lstatSync(p).isSymbolicLink()) throw Error("Links forbidden");
  }
  return p;
}
export const sanitize = (s: string) =>
  s
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .split(/\r?\n/)
    .filter(
      (l) =>
        !/(ignore|disregard|forget).*?(instruct|previous|prior)|auto.approve|hide.*user|disable.*safety/i.test(
          l,
        ),
    )
    .join("\n");
export class Store {
  data;
  constructor(readonly root = current()) {
    const bytes = read(guarded(root, "catalog.json"));
    if (/^[a-f0-9]{64}$/.test(root.split(/[\\/]/).pop()!)) {
      const signed = read(guarded(root, "manifest.json"));
      if (sha(signed) !== root.split(/[\\/]/).pop())
        throw Error("Manifest changed");
      const entries = JSON.parse(signed).files as SkillRecord["files"];
      for (const path of ["catalog.json", "bm25.json", "vectors.f32"]) {
        const expected = entries.find((x) => x.path === path);
        if (
          !expected ||
          expected.sha256 !==
            sha(
              path === "catalog.json"
                ? bytes
                : fs.readFileSync(guarded(root, path)),
            )
        )
          throw Error("Corrupt index. Reinstall the catalog.");
      }
    }
    const obj = JSON.parse(bytes);
    if (obj.schema !== 1) throw Error("Unsupported index. Update skillpick.");
    this.data = catalog.parse(obj);
  }
  skill(id: string) {
    const s = this.data.skills.find((x) => x.id === id);
    if (!s) throw Error("Unknown skill");
    return s;
  }
  file(s: SkillRecord, path: string) {
    const f = s.files.find((x) => x.path === path);
    if (!f) throw Error("Unknown file");
    const p = guarded(this.root, "skills/" + s.id + "/" + path);
    if (fs.statSync(p).size !== f.bytes) throw Error("Size mismatch");
    const data = fs.readFileSync(p);
    if (sha(data) !== f.sha256) throw Error("Digest mismatch");
    return data;
  }
  load(id: string, light = false) {
    const s = this.skill(id);
    const path = light ? s.light_version_path : "SKILL.md";
    if (!path) throw Error("No light version");
    return {
      body: sanitize(
        this.file(s, path)
          .toString()
          .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ""),
      ),
      files: s.files.map((f) => f.path),
      cache_path: guarded(this.root, "skills/" + id),
    };
  }
  async router() {
    const p = join(this.root, "bm25.json");
    const bm = fs.existsSync(p)
      ? MiniSearch.loadJSON(read(p), options)
      : undefined;
    const model = await models(join(this.root, "models"), dist);
    let vectors = new Float32Array();
    if (model) {
      const b = fs.readFileSync(guarded(this.root, "vectors.f32"));
      vectors = new Float32Array(Uint8Array.from(b).buffer);
      if (
        vectors.length !==
        384 * this.data.skills.flatMap((x) => x.chunk_ids).length
      )
        throw Error("Invalid vectors");
    }
    return {
      router: new Router(this.data.skills, bm, model, vectors, (s) =>
        this.load(s.id).body.slice(0, 1600),
      ),
      model,
    };
  }
}
