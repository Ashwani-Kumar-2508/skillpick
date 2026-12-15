import { createHash } from "node:crypto";
import type { SkillRecord } from "./schema";
import { buildPostings } from "./adaptive";
import { CapabilityIndex, type CachedCapabilities } from "./capabilities";
import { linked } from "./tiers";

// Cache only a verified build. Changes to ownership, searchable metadata
// or any passage must go through the normal validation and indexing path.
function key(skills: SkillRecord[], raw: Buffer) {
  return createHash("sha256")
    .update("postings-v1")
    .update(
      JSON.stringify(
        skills.map((s) => [
          s.id,
          s.name,
          s.description,
          linked(s),
          s.chunk_ids,
          s.routing,
          s.triggers,
          s.anti_triggers,
        ]),
      ),
    )
    .update(raw)
    .digest();
}
const digest = (b: Buffer) => createHash("sha256").update(b).digest();
const termKey = (s: string) =>
  createHash("sha256").update(s).digest("hex").slice(0, 24);
export function packPostings(skills: SkillRecord[], raw: Buffer) {
  const chunks = JSON.parse(raw.toString("utf8"));
  if (chunks.length > 65535)
    throw Error("Posting cache exceeds 16-bit capacity");
  const map = buildPostings(skills, chunks);
  const { terms, exclusions } = new CapabilityIndex(skills, chunks).pack(
    termKey,
  );
  // Sorted 96-bit keys and offsets let search read only matching rows.
  // Each row holds document frequency, passage IDs and capability weights.
  const entries = new Map([...map].map(([term, p]) => [termKey(term), p]));
  const weights = new Map(terms);
  if (entries.size !== map.size || weights.size !== terms.length)
    throw Error("Duplicate posting key");
  const keys = [...new Set([...entries.keys(), ...weights.keys()])].sort();
  const meta = Buffer.from(JSON.stringify(exclusions));
  const body = Buffer.alloc(
    8 +
      meta.length +
      keys.reduce(
        (n, k) =>
          n +
          22 +
          2 * (entries.get(k)?.chunks.length ?? 0) +
          3 * (weights.get(k)?.length ?? 0),
        0,
      ),
  );
  body.writeUInt32LE(meta.length);
  body.writeUInt32LE(keys.length, 4);
  meta.copy(body, 8);
  let offset = 8 + meta.length,
    pos = offset + keys.length * 16;
  for (const k of keys) {
    body.write(k, offset, 12, "hex");
    offset = body.writeUInt32LE(pos, offset + 12);
    const entry = entries.get(k);
    pos = body.writeUInt16LE(entry?.frequency ?? 0, pos);
    pos = body.writeUInt16LE(entry?.chunks.length ?? 0, pos);
    for (const n of entry?.chunks ?? []) pos = body.writeUInt16LE(n, pos);
    const items = weights.get(k) ?? [];
    pos = body.writeUInt16LE(items.length, pos);
    for (const [i, w] of items) {
      pos = body.writeUInt16LE(i, pos);
      if (!Number.isInteger(w * 10)) throw Error("Invalid capability weight");
      pos = body.writeUInt8(w * 10, pos);
    }
  }
  return Buffer.concat([key(skills, raw), digest(body), body]);
}
export function readPostings(data: Buffer, skills: SkillRecord[], raw: Buffer) {
  if (
    !data.subarray(0, 32).equals(key(skills, raw)) ||
    !data.subarray(32, 64).equals(digest(data.subarray(64)))
  )
    return;
  const start = 72 + data.readUInt32LE(64),
    count = data.readUInt32LE(68);
  const exclusions: CachedCapabilities["exclusions"] = JSON.parse(
    data.toString("utf8", 72, start),
  );
  function lookup(hash: string) {
    const needle = Buffer.from(hash, "hex");
    let lo = 0,
      hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1,
        offset = start + mid * 16;
      const cmp = data.compare(needle, 0, 12, offset, offset + 12);
      if (cmp === 0) return 64 + data.readUInt32LE(offset + 12);
      if (cmp < 0) lo = mid + 1;
      else hi = mid;
    }
  }
  return {
    capabilities: {
      hash: termKey,
      exclusions,
      find(hash: string) {
        const row = lookup(hash);
        if (!row) return;
        const pos = row + 4 + 2 * data.readUInt16LE(row + 2);
        const size = data.readUInt16LE(pos);
        if (!size) return;
        return Array.from({ length: size }, (_, j) => ({
          id: skills[data.readUInt16LE(pos + 2 + j * 3)].id,
          weight: data[pos + 4 + j * 3] / 10,
        }));
      },
    },
    get(term: string) {
      const pos = lookup(termKey(term));
      if (!pos || !data.readUInt16LE(pos)) return;
      const chunks = new Uint16Array(data.readUInt16LE(pos + 2));
      for (let j = 0; j < chunks.length; j++)
        chunks[j] = data.readUInt16LE(pos + 4 + 2 * j);
      return { chunks, frequency: data.readUInt16LE(pos) };
    },
  };
}
