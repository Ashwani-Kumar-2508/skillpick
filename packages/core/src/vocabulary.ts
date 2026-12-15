import { createHash } from "node:crypto";
import { tokens, informative } from "./evidence";
import { profileKey } from "./intents";
import type { SkillRecord } from "./schema";

const features = (s: string) =>
  new Set(
    tokens(s)
      .filter((t) => t.length > 1 && informative(t))
      .map((t) => t.replace(/^(.{4,}?)(ing|ed|ion)$/, "$1")),
  );
const code = (term: string) =>
  createHash("sha256").update(term).digest().readUInt32LE();
const header = "SKPVOC01";
// Fixed width postings. Store only hashed terms and quantized weights.
// The 16-byte key binds rows to the original catalog revision.
export function encodeVocabulary(skills: SkillRecord[], samples: string[][]) {
  const lists = new Map<number, Map<number, number>>();
  for (const [i, s] of skills.entries()) {
    const add = (text: string, weight: number) => {
      for (const t of features(text)) {
        const id = code(t);
        let list = lists.get(id);
        if (!list) lists.set(id, (list = new Map()));
        list.set(i, (list.get(i) ?? 0) + weight);
      }
    };
    for (const text of samples[i]) add(text, 1);
    add(s.description, 1.5);
    add(s.name, 3);
  }
  const start = 12 + skills.length * 16;
  const data = Buffer.alloc(
    start + 8 * [...lists.values()].reduce((n, m) => n + m.size, 0),
  );
  data.write(header);
  data.writeUInt32LE(skills.length, 8);
  skills.forEach((s, i) => data.write(profileKey(s), 12 + i * 16, 16, "hex"));
  let cursor = start;
  for (const id of [...lists.keys()].sort((a, b) => a - b)) {
    const list = lists.get(id)!;
    const idf = Math.log((1 + skills.length) / (1 + list.size));
    for (const [i, weight] of list) {
      data.writeUInt32LE(id, cursor);
      data.writeUInt16LE(i, cursor + 4);
      data.writeUInt16LE(
        Math.round(1000 * idf * Math.log1p(weight)),
        cursor + 6,
      );
      cursor += 8;
    }
  }
  return data;
}

export class Vocabulary {
  private ids: (string | undefined)[] = [];
  private start: number;
  constructor(
    private data: Buffer,
    skills: SkillRecord[],
  ) {
    const count = data.readUInt32LE(8);
    this.start = 12 + 16 * count;
    if (
      data.toString("ascii", 0, 8) !== header ||
      this.start > data.length ||
      (data.length - this.start) % 8 !== 0
    )
      throw Error("Invalid vocabulary");
    const keys = new Map(skills.map((s) => [profileKey(s), s.id]));
    for (let i = 12; i < this.start; i += 16)
      this.ids.push(keys.get(data.toString("hex", i, i + 16)));
  }
  search(text: string) {
    const scores = new Map<string, number>();
    for (const t of features(text)) {
      const id = code(t);
      let lo = 0,
        hi = (this.data.length - this.start) / 8;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (this.data.readUInt32LE(this.start + 8 * mid) < id) lo = mid + 1;
        else hi = mid;
      }
      for (
        let i = this.start + lo * 8;
        i < this.data.length && this.data.readUInt32LE(i) === id;
        i += 8
      ) {
        const skill = this.ids[this.data.readUInt16LE(i + 4)];
        const weight = this.data.readUInt16LE(i + 6);
        if (skill && weight)
          scores.set(skill, (scores.get(skill) ?? 0) + weight / 1000);
      }
    }
    return scores;
  }
}
