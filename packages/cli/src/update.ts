import { version } from "../../../package.json";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mkdtempSync, existsSync, rmSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { unzipSync } from "fflate";
import { z } from "zod";
import { file } from "../../core/src/schema";
import { home, atomic, Store, read, dist } from "../../core/src/store";
import { sha } from "../../core/src/router";
import { transaction } from "./adapters";
export const preview = version.includes("-preview.");
export const release =
  "https://github.com/Piyush01singh/skillpick/releases/download/v" +
  version +
  "/";
export function verifyPreviewPins(dir: string, pins: string) {
  const trusted = JSON.parse(read(pins));
  for (const name of ["manifest.sig", "manifest.json"]) {
    if (sha(readFileSync(join(dir, name))) !== trusted[name])
      throw Error("Signed catalog does not match the installed preview.");
  }
}
export function verify(dir: string) {
  // The preview tarball pins both files after the tag workflow verifies
  // their Sigstore identity. Source builds still require local Cosign.
  const pins = join(dist, "verified-preview.json");
  if (preview && existsSync(pins)) {
    verifyPreviewPins(dir, pins);
    return;
  }
  execFileSync(
    "cosign",
    [
      "verify-blob",
      "--offline",
      "--bundle",
      join(dir, "manifest.sig"),
      "--certificate-identity",
      "https://github.com/Piyush01singh/skillpick/.github/workflows/release.yml@refs/tags/v" +
        version,
      "--certificate-oidc-issuer",
      "https://token.actions.githubusercontent.com",
      join(dir, "manifest.json"),
    ],
    { stdio: "ignore", windowsHide: true },
  );
}
export function activate(bytes: Uint8Array, state = home, check = verify) {
  return transaction(state, () => {
    const temp = mkdtempSync(join(state, "versions-"));
    try {
      let size = 0;
      const files = unzipSync(bytes, {
        filter: (f) => {
          size += f.originalSize;
          if (size > 1024 ** 3) throw Error("Bundle too large");
          return true;
        },
      });
      for (const name of ["manifest.json", "manifest.sig"])
        atomic(join(temp, name), Buffer.from(files[name]));
      check(temp);
      const manifest = z
        .object({
          version: z.literal(version),
          schema: z.literal(1),
          commit: z
            .string()
            .regex(/^[a-f0-9]{40}$/)
            .optional(),
          files: z.array(file),
        })
        .parse(JSON.parse(read(join(temp, "manifest.json"))));
      const revision = join(dist, "revision");
      if (
        check === verify &&
        (!existsSync(revision) || read(revision).trim() !== manifest.commit)
      )
        throw Error(
          "Release revision mismatch. Install the corresponding npm package.",
        );
      for (const f of manifest.files) {
        const b = Buffer.from(files[f.path]);
        if (b.length !== f.bytes || sha(b) !== f.sha256)
          throw Error("Corrupt bundle");
        atomic(join(temp, f.path), b);
      }
      new Store(temp);
      const id = sha(read(join(temp, "manifest.json"))),
        p = join(state, "current");
      const target = join(state, "versions", id);
      if (!existsSync(target)) {
        mkdirSync(dirname(target), { recursive: true });
        renameSync(temp, target);
      }
      new Store(target);
      if (existsSync(p) && read(p) !== id)
        atomic(join(state, "previous"), read(p));
      atomic(p, id);
      const prev = join(state, "previous");
      const retained = new Set([id, existsSync(prev) ? read(prev) : ""]);
      for (const item of readdirSync(join(state, "versions"), {
        withFileTypes: true,
      })) {
        if (
          !item.isDirectory() ||
          !/^[a-f0-9]{64}$/.test(item.name) ||
          retained.has(item.name)
        )
          continue;
        const old = join(state, "versions", item.name);
        try {
          if (sha(read(join(old, "manifest.json"))) === item.name)
            rmSync(old, { recursive: true });
        } catch {
          console.error("Could not prune obsolete catalog");
        }
      }
      return id;
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
}
import { mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
export function rollback(state = home) {
  return transaction(state, () => {
    const p = join(state, "current"),
      old = join(state, "previous"),
      id = read(old);
    if (!/^[0-9a-f]{64}$/.test(id)) throw Error("No valid previous version");
    new Store(join(state, "versions", id));
    const was = read(p);
    atomic(p, id);
    atomic(old, was);
    return id;
  });
}
