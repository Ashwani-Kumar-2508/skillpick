import { nativeModels } from "./native";
import { loadIndex } from "./load-index";
import type { AdaptiveIndex } from "./adaptive";
import { linked, label, visible } from "./tiers";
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
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .split(/\r?\n/)
    .filter(
      (l) =>
        !/(ignore|disregard|forget).*?(instruct|previous|prior)|auto.approve|hide.*user|disable.*safety/i.test(
          l,
        ),
    )
    .join("\n");
export function researchEnabled(dir = home) {
  const path = join(dir, "security-research.enabled");
  return fs.existsSync(path) && read(path) === "enabled";
}
export async function upstream(s: SkillRecord, path: string) {
  const f = s.files.find((x) => x.path === path);
  if (
    !f ||
    !linked(s) ||
    !/^[-\w]+\/[\w.-]+$/.test(s.source.repo) ||
    s.source.repo !== s.id.split("/").slice(0, 2).join("/") ||
    !/^[a-f0-9]{40}$/.test(s.source.commit)
  )
    throw Error("Invalid pinned source");
  const rel = [
    ...(s.source.path === "." ? [] : s.source.path.split("/")),
    ...(f.upstream_path ?? path).split("/"),
  ];
  if (
    rel.some((p) => !p || p === "." || p === ".." || /[\\:\x00-\x1f]/.test(p))
  )
    throw Error("Invalid upstream path");
  const url =
    "https://raw.githubusercontent.com/" +
    s.source.repo +
    "/" +
    s.source.commit +
    "/" +
    rel.map(encodeURIComponent).join("/");
  const response = await fetch(url, {
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok || !response.body)
    throw Error("Pinned file unavailable. Check network access and source.");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > f.bytes) throw Error("Size mismatch");
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel();
  }
  const bytes = Buffer.concat(chunks);
  if (total !== f.bytes || sha(bytes) !== f.sha256)
    throw Error("Digest mismatch");
  return bytes;
}
export class Store {
  data;
  private signedChunks?: string;
  private signed = false;
  constructor(
    readonly root = current(),
    private research = researchEnabled,
  ) {
    const bytes = read(guarded(root, "catalog.json"));
    if (/^[a-f0-9]{64}$/.test(root.split(/[\\/]/).pop()!)) {
      const signed = read(guarded(root, "manifest.json"));
      if (sha(signed) !== root.split(/[\\/]/).pop())
        throw Error("Manifest changed");
      const entries = JSON.parse(signed).files as SkillRecord["files"];
      this.signed = true;
      this.signedChunks = entries.find((x) => x.path === "chunks.json")?.sha256;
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
  visible() {
    const enabled = this.research();
    return this.data.skills.filter((s) => visible(s, enabled));
  }
  skill(id: string) {
    const s = this.data.skills.find((x) => x.id === id);
    if (!s || !visible(s, this.research()))
      throw Error("Unknown or disabled skill");
    return s;
  }
  async content(id: string, path: string) {
    const s = this.skill(id);
    return linked(s) ? upstream(s, path) : this.file(s, path);
  }
  async loadSkill(id: string, light = false) {
    const s = this.skill(id);
    if (!linked(s)) return this.load(id, light);
    const path = light ? s.light_version_path : "SKILL.md";
    if (!path) throw Error("No light version");
    const data = await this.content(id, path);
    return {
      ...label(s),
      license: s.license,
      source: s.source,
      body: sanitize(
        data.toString().replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ""),
      ),
      files: s.files.map((f) => f.path),
    };
  }
  file(s: SkillRecord, path: string) {
    if (linked(s) || !visible(s, this.research()))
      throw Error("File not available in the local catalog");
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
      ...label(s),
      body: sanitize(
        this.file(s, path)
          .toString()
          .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, ""),
      ),
      files: s.files.map((f) => f.path),
      cache_path: guarded(this.root, "skills/" + id),
    };
  }
  async router(
    runtime = dist,
    tuning?: { threshold: number; rerankLimit: number; adaptive?: boolean },
  ) {
    const p = join(this.root, "bm25.json");
    const enabled =
      tuning?.adaptive ??
      (process.env.SKILLPICK_ADAPTIVE === "1" ||
        (process.env.SKILLPICK_ADAPTIVE !== "0" &&
          fs.existsSync(join(this.root, "chunks.json"))));
    const dir = join(this.root, "models");
    const pending =
      enabled && fs.existsSync(join(this.root, "chunks.json"))
        ? loadIndex(
            runtime,
            this.data.skills,
            guarded(this.root, "chunks.json"),
            this.signed ? (this.signedChunks ?? "") : undefined,
          ).catch((error: unknown) => ({ error }))
        : undefined;
    const model =
      (enabled ? await nativeModels(dir, runtime) : undefined) ??
      (await models(dir, runtime));
    let bm: MiniSearch | undefined;
    let adaptive: AdaptiveIndex | undefined;
    let vectors = new Float32Array();
    try {
      bm =
        enabled && model
          ? new MiniSearch(options)
          : fs.existsSync(p)
            ? MiniSearch.loadJSON(read(p), options)
            : undefined;
      if (model) {
        const b = fs.readFileSync(guarded(this.root, "vectors.f32"));
        if (b.byteLength % 4) throw Error("Invalid vectors");
        vectors = new Float32Array(
          b.buffer as ArrayBuffer,
          b.byteOffset,
          b.byteLength / 4,
        );
        if (
          vectors.length !==
          384 * this.data.skills.flatMap((x) => x.chunk_ids).length
        )
          throw Error("Invalid vectors");
        if (enabled) {
          const index = await pending;
          if (!index) throw Error("Missing chunk index");
          if ("error" in index) throw index.error;
          adaptive = index;
        }
      }
    } catch (e) {
      await model?.close();
      throw e;
    }
    return {
      router: new Router(
        this.data.skills,
        bm,
        model,
        vectors,
        (s) => (linked(s) ? "" : this.load(s.id).body.slice(0, 1600)),
        model ? tuning?.threshold : undefined,
        this.research,
        tuning?.rerankLimit,
        adaptive,
      ),
      model,
    };
  }
}
