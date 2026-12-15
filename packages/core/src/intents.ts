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
const multiHeader = "SKPINT02";
const stride = 16 + dimension;
const multiSlots = 4;
const multiStride = 16 + multiSlots * dimension;

function quantize(vec: Float32Array, out: Buffer, offset: number) {
  const scale = Math.max(...vec.map(Math.abs)) / 127;
  if (!Number.isFinite(scale) || !scale)
    throw Error("Invalid intent centroid");
  for (let j = 0; j < dimension; j++)
    out.writeInt8(Math.round(vec[j] / scale), offset + j);
}

function normalizeVec(v: Float32Array) {
  const out = new Float32Array(v);
  let norm = 0;
  for (let k = 0; k < dimension; k++) norm += out[k] * out[k];
  if (!norm) throw Error("Invalid intent row");
  norm = Math.sqrt(norm);
  for (let k = 0; k < dimension; k++) out[k] /= norm;
  return out;
}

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
    quantize(sum, out, offset + 16);
  }
  return out;
}

export function encodeMultiIntents(
  skills: SkillRecord[],
  samples: Float32Array[][],
) {
  const out = Buffer.alloc(multiHeader.length + skills.length * multiStride);
  out.write(multiHeader);
  for (const [i, s] of skills.entries()) {
    const group = samples[i];
    if (!group.length) throw Error("Invalid intent centroid");
    const offset = multiHeader.length + i * multiStride;
    out.write(profileKey(s), offset, 16, "hex");
    const sum = new Float32Array(dimension);
    const normed = group.map((v) => {
      if (v.length !== dimension) throw Error("Expected 384 dimensions");
      for (let j = 0; j < dimension; j++) sum[j] += v[j];
      return normalizeVec(v);
    });
    const centroid = normalizeVec(sum);
    const prototypes: Float32Array[] = [centroid];
    // Farthest-first selection to capture diverse user phrasings.
    while (prototypes.length < multiSlots) {
      let bestIdx = 0;
      let bestMinSim = Infinity;
      for (let idx = 0; idx < normed.length; idx++) {
        let maxSim = -Infinity;
        for (const p of prototypes) {
          let dot = 0;
          for (let k = 0; k < dimension; k++) dot += normed[idx][k] * p[k];
          if (dot > maxSim) maxSim = dot;
        }
        if (maxSim < bestMinSim) {
          bestMinSim = maxSim;
          bestIdx = idx;
        }
      }
      prototypes.push(normed[bestIdx]);
    }
    for (let slot = 0; slot < multiSlots; slot++)
      quantize(prototypes[slot], out, offset + 16 + slot * dimension);
  }
  return out;
}

export class IntentModel {
  private rows = new Map<string, number>();
  private data: Int8Array = new Int8Array(0);
  private norms: Float32Array = new Float32Array(0);
  private slots = 1;
  get size() {
    return this.rows.size;
  }
  constructor(data: Buffer, skills: SkillRecord[]) {
    const magic = data.toString("ascii", 0, header.length);
    const isMulti = magic === multiHeader;
    const rowStride = isMulti ? multiStride : stride;
    this.slots = isMulti ? multiSlots : 1;
    if (
      (magic !== header && !isMulti) ||
      (data.length - header.length) % rowStride !== 0
    )
      throw Error("Invalid intent model");
    const ids = new Map(skills.map((s) => [profileKey(s), s.id]));
    const count = (data.length - header.length) / rowStride;
    this.data = new Int8Array(count * this.slots * dimension);
    this.norms = new Float32Array(count * this.slots);
    let rowIdx = 0;
    for (let i = header.length; i < data.length; i += rowStride) {
      const id = ids.get(data.toString("hex", i, i + 16));
      if (!id) continue;
      if (this.rows.has(id)) throw Error("Invalid intent row");
      this.rows.set(id, rowIdx);
      for (let slot = 0; slot < this.slots; slot++) {
        const srcOffset = i + 16 + slot * dimension;
        const dstOffset = (rowIdx * this.slots + slot) * dimension;
        let norm = 0;
        for (let k = 0; k < dimension; k++) {
          const val = data.readInt8(srcOffset + k);
          this.data[dstOffset + k] = val;
          norm += val * val;
        }
        if (!norm) throw Error("Invalid intent row");
        this.norms[rowIdx * this.slots + slot] = Math.sqrt(norm);
      }
      rowIdx++;
    }
  }
  // Queries from both local encoders are already normalized.
  similarity(id: string, q: Float32Array) {
    const rowIdx = this.rows.get(id);
    if (rowIdx === undefined) return 0;
    const base = rowIdx * this.slots;
    let cDot = 0;
    const cOff = base * dimension;
    for (let k = 0; k < dimension; k++) cDot += this.data[cOff + k] * q[k];
    const centroidDot = cDot / this.norms[base];
    if (this.slots === 1) return centroidDot;
    let maxDot = centroidDot;
    for (let s = 1; s < this.slots; s++) {
      const off = (base + s) * dimension;
      let dot = 0;
      for (let k = 0; k < dimension; k++) dot += this.data[off + k] * q[k];
      const sim = dot / this.norms[base + s];
      if (sim > maxDot) maxDot = sim;
    }
    return 0.80 * centroidDot + 0.20 * maxDot;
  }
}
