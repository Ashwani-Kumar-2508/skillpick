import { checkPrivateSet, checkTrainingOverlap } from "./independence";
import { metrics, validateSets, checkRelevance } from "./metrics";
import { profileFor } from "./diagnostic";
import { readFileSync } from "node:fs";
import { Store } from "../packages/core/src/store";
import assert from "node:assert/strict";
import { encode } from "gpt-tokenizer";
import { resolve } from "node:path";

const lines = (name: string) =>
  readFileSync("benchmarks/" + name + ".jsonl", "utf8")
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .map((s, i) => {
      try {
        return JSON.parse(s);
      } catch {
        throw Error("Malformed " + name + " record " + (i + 1));
      }
    });
const { profile, tuning } = profileFor(
  process.argv.includes("--baseline") || process.argv.includes("--candidate")
    ? process.argv
    : [...process.argv, "--adaptive"],
);
const publicCheck = process.argv.includes("--public-check");
const release = process.argv.includes("--budgets");
assert.ok(!(release && publicCheck), "Release budgets require private data");
const budgets = release || publicCheck;
const rows = publicCheck ? lines("routing") : undefined;
const g = rows ? rows.filter((x) => x.id) : lines("golden"),
  n = rows ? rows.filter((x) => !x.id) : lines("negatives");
const start = performance.now();
const store = new Store(resolve("catalog/build"), () => false);
const { positives, negatives } = validateSets(store.visible(), g, n);
checkTrainingOverlap([...positives, ...negatives]);
if (!publicCheck) checkPrivateSet([...positives, ...negatives]);
if (budgets) {
  assert.ok(
    positives.length >= 150 && negatives.length >= 50,
    "Need 150 independent positives and 50 independent negatives",
  );
}
const { router, model } = await store.router(resolve("dist"), tuning);
try {
  assert.ok(
    model,
    "Hybrid runtime required. Run pnpm runtime and verify catalog/build/models.",
  );
  const times: number[] = [];
  let coldMs = 0,
    maxTokens = 0,
    answered = 0;
  const accuracy = await metrics(router, positives, negatives, (reply, ms) => {
    assert.equal(reply.engine, "hybrid");
    if (coldMs === 0) coldMs = performance.now() - start;
    else times.push(ms);
    if (reply.results.length) answered++;
    maxTokens = Math.max(maxTokens, encode(JSON.stringify(reply)).length);

    if ((times.length + 1) % 10 === 0)
      console.error(
        times.length + 1 + "/" + (positives.length + negatives.length),
      );
  });
  const p95ms = times.sort((a, b) => a - b)[Math.ceil(0.95 * times.length) - 1];
  const peakMiB = process.resourceUsage().maxRSS / 1024;
  const precision = answered
    ? Math.round(accuracy.hit1 * positives.length) / answered
    : null;
  console.log(
    JSON.stringify(
      {
        engine: "hybrid",
        dataset: publicCheck ? "public regression" : "private",
        profile,
        positives: positives.length,
        negatives: negatives.length,
        ...accuracy,
        precision,
        coldMs,
        p95ms,
        peakMiB,
        maxTokens,
      },
      null,
      2,
    ),
  );
  if (budgets) {
    checkRelevance({ ...accuracy, precision });
    assert.ok(coldMs < 2500, "cold latency");
    assert.ok(maxTokens <= 300, "response size");
    assert.ok(peakMiB < 350, "search RSS");
    assert.ok(p95ms < 300, "warm p95");
  }
} finally {
  await model?.close();
}
