import { assertUnseen, fingerprintCorpus } from "../benchmarks/independence";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { encodeVocabulary } from "../packages/core/src/vocabulary";
import { packPostings } from "../packages/core/src/postings";
import { Store } from "../packages/core/src/store";
import { nativeModels } from "../packages/core/src/native";
import { encodeIntents, splitExamples } from "../packages/core/src/intents";
import { extractProfile } from "../packages/core/src/capabilities";
import { linked } from "../packages/core/src/tiers";
import { sha } from "../packages/core/src/router";
const { skills } = new Store(resolve("catalog/build"), () => false).data;
const chunksRaw = readFileSync("catalog/build/chunks.json");
const chunks = JSON.parse(chunksRaw.toString("utf8")) as { id: string; text: string }[];
writeFileSync(
  "packages/core/postings.bin",
  packPostings(skills, chunksRaw),
);
if (process.argv.includes("--postings-only")) process.exit(0);
const dir = "catalog/.work/evals/done/";
const labels = new Map<string, string[]>();
for (const file of readdirSync(dir)
  .sort()
  .filter((x) => /^batch-\d{3}\.json$/.test(x))) {
  for (const row of JSON.parse(readFileSync(dir + file, "utf8")).results) {
    if (labels.has(row.id)) throw Error("Duplicate source row");
    labels.set(row.id, row.should_trigger);
  }
}
const split = skills.map((s) => splitExamples(s.id, labels.get(s.id) ?? []));
const enrichedSkills = skills.map((s) => {
  const body = !linked(s)
    ? s.chunk_ids
        .slice(1, 4)
        .map((id) => chunks[Number(id)]?.text ?? "")
        .join("\n")
    : "";
  return { ...s, ...extractProfile(s, body) };
});
const fingerprints = fingerprintCorpus(split.flatMap((x) => x.train));
assertUnseen(
  fingerprints,
  split.flatMap((x) => x.reserved.map((task) => ({ task }))),
);
writeFileSync("benchmarks/training.bin", fingerprints);
const vocab = encodeVocabulary(
  enrichedSkills,
  split.map((x) => x.train),
);
writeFileSync("packages/core/vocabulary.bin", vocab);
console.log({ vocabulary: sha(vocab) });
if (process.argv.includes("--vocabulary-only")) process.exit(0);
const model = await nativeModels(
  resolve("catalog/build/models"),
  resolve("dist"),
);
if (!model) throw Error("Build the native runtime first");
try {
  const samples: Float32Array[][] = [];
  for (const [i, row] of split.entries()) {
    const group: Float32Array[] = [];
    for (const prompt of row.train) group.push(await model.embed(prompt));
    samples.push(group);
    if ((i + 1) % 100 === 0) console.log(i + 1, skills.length);
  }
  const data = encodeIntents(skills, samples);
  writeFileSync("packages/core/intents.bin", data);
  console.log({ rows: skills.length, sha: sha(data) });
} finally {
  await model.close();
}
