import { createHash } from "node:crypto";
import type { SkillRecord } from "./schema";

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

// Keep the historical diagnostic slot untouched. Reserve two more examples
// for validation before embedding any development data.
export function splitExamples(id: string, examples: string[]) {
  if (
    examples.length !== 10 ||
    new Set(examples.map((x) => x.trim().toLowerCase())).size !== 10
  )
    throw Error("Expected ten distinct examples");
  const i = parseInt(hash("m8-v1/" + id).slice(0, 8), 16) % 10;
  const ordered = [...examples.slice(i), ...examples.slice(0, i)];
  return { reserved: ordered.slice(0, 3), train: ordered.slice(3) };
}
const dimension = 384;
export const profileKey = (s: SkillRecord) =>
  hash(JSON.stringify([s.id, s.name, s.version, s.description])).slice(0, 32);
const header = "SKPINT01";
const stride = 16 + dimension;
export function encodeIntents(
  skills: SkillRecord[],
  samples: Float32Array[][],
) {
  const out = Buffer.alloc(header.length + skills.length * stride);
  out.write(header);
  for (const [i, s] of skills.entries()) {
    const offset = header.length + i * stride;
    out.write(profileKey(s), offset, 16, "hex");
    const sum = new Float32Array(dimension);
    for (const v of samples[i]) {
      if (v.length !== dimension) throw Error("Expected 384 dimensions");
      for (let j = 0; j < dimension; j++) sum[j] += v[j];
    }
    const scale = Math.max(...sum.map(Math.abs)) / 127;
    if (!Number.isFinite(scale) || !scale)
      throw Error("Invalid intent centroid");
    for (let j = 0; j < dimension; j++)
      out.writeInt8(Math.round(sum[j] / scale), offset + 16 + j);
  }
  return out;
}
export class IntentModel {
  private rows = new Map<string, Float32Array>();
  get size() {
    return this.rows.size;
  }
  constructor(data: Buffer, skills: SkillRecord[]) {
    if (
      data.toString("ascii", 0, header.length) !== header ||
      (data.length - header.length) % stride !== 0
    )
      throw Error("Invalid intent model");
    const ids = new Map(skills.map((s) => [profileKey(s), s.id]));
    for (let i = header.length; i < data.length; i += stride) {
      const id = ids.get(data.toString("hex", i, i + 16));
      if (!id) continue;
      const v = Float32Array.from(
        new Int8Array(data.buffer, data.byteOffset + i + 16, dimension),
      );
      let norm = 0;
      for (let k = 0; k < dimension; k++) norm += v[k] * v[k];
      if (!norm || this.rows.has(id)) throw Error("Invalid intent row");
      norm = Math.sqrt(norm);
      for (let k = 0; k < dimension; k++) v[k] /= norm;
      this.rows.set(id, v);
    }
  }
  // Queries from both local encoders are already normalized.
  similarity(id: string, q: Float32Array) {
    const row = this.rows.get(id);
    if (!row) return 0;
    let dot = 0;
    for (let k = 0; k < dimension; k++) dot += row[k] * q[k];
    return dot;
  }
}
