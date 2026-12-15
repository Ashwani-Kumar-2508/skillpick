import { checkTrainingOverlap } from "./independence";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { Router, sha } from "../packages/core/src/router";
import { validateSets, metrics } from "./metrics";

const data = readFileSync("benchmarks/routing.jsonl", "utf8");
const rows = data
  .trim()
  .split(/\r?\n/)
  .map((line) => JSON.parse(line));
const store = new Store(resolve("catalog/build"), () => false);
const base = validateSets(
  store.visible(),
  rows.filter((x) => x.id),
  rows.filter((x) => !x.id),
);
checkTrainingOverlap([...base.positives, ...base.negatives]);
const variants = [
  (t: string) => t,
  (t: string) => "Could you help me with this? " + t,
  (t: string) => t + " please, keep it simple.",
  (t: string) => "My task today is to " + t,
  (t: string) => t + " — explain the approach first.",
  (t: string) => "Can you " + t + "?",
  (t: string) => "I need help. " + t + " and give me a short summary.",
  (t: string) =>
    t.replace(/\b([a-z]{2})([a-z])([a-z])([a-z]{2,})\b/i, "$1$3$2$4") + " pls",
  (t: string) =>
    t
      .replace(/\b(the|a|an|for|to|in|my|our|and|with|of)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim() + "...",
  (t: string) => "Please walk me through this step by step: " + t,
];
const stress = process.argv.includes("--stress");
const keyword = process.argv.includes("--keyword");
const suite = stress ? variants.slice(1) : variants.slice(0, 1);
const expand = <T extends { task: string }>(items: T[]) =>
  suite.flatMap((fn) => items.map((x) => ({ ...x, task: fn(x.task) })));
const { positives, negatives } = validateSets(
  store.visible(),
  expand(base.positives),
  expand(base.negatives),
);
const { router, model } = keyword
  ? { router: new Router(store.data.skills), model: undefined }
  : await store.router(resolve("dist"));
if (!keyword && !model) throw Error("Models required for hybrid evaluation");
let answers = 0;
const times: number[] = [];
try {
  const scores = await metrics(router, positives, negatives, (reply, ms) => {
    if (times.length < positives.length && reply.results.length) answers++;
    times.push(ms);
    if (times.length % 100 === 0)
      console.error(times.length + "/" + (positives.length + negatives.length));
  });
  console.log(
    JSON.stringify({
      suite: sha(data),
      catalog: sha(readFileSync("catalog/build/catalog.json")),
      stress,
      keyword,
      positives: positives.length,
      negatives: negatives.length,
      answers,
      ...scores,
      precision: answers
        ? Math.round(scores.hit1 * positives.length) / answers
        : null,
      p95: Math.round(
        times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1],
      ),
    }),
  );
} finally {
  await model?.close();
}
