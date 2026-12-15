import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const bytes = 16;
function fingerprint(task: string) {
  return createHash("sha256")
    .update(
      task
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ""),
    )
    .digest()
    .subarray(0, bytes);
}
export function fingerprintCorpus(tasks: string[]) {
  return Buffer.concat(tasks.map(fingerprint).sort(Buffer.compare));
}
export function assertUnseen(corpus: Buffer, rows: { task: string }[]) {
  if (!corpus.length || corpus.length % bytes)
    throw Error("Invalid training fingerprints");
  const known = new Set<string>();
  for (let i = 0; i < corpus.length; i += bytes)
    known.add(corpus.toString("hex", i, i + bytes));
  for (const { task } of rows)
    if (known.has(fingerprint(task).toString("hex")))
      throw Error("Prompt overlap with development data");
}
export function checkTrainingOverlap(rows: { task: string }[]) {
  assertUnseen(readFileSync("benchmarks/training.bin"), rows);
}
export function checkPrivateSet(rows: { task: string }[]) {
  const publicTasks = ["generalization", "breadth", "routing"].flatMap((name) =>
    readFileSync("benchmarks/" + name + ".jsonl", "utf8")
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line).task as string),
  );
  assertUnseen(fingerprintCorpus(publicTasks), rows);
  const unique = new Set(
    rows.map((row) => fingerprint(row.task).toString("hex")),
  );
  if (unique.size !== rows.length)
    throw Error("Duplicate private evaluation prompt");
}
