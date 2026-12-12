import { metrics } from "./metrics";
import { readFileSync } from "node:fs";
import { Store } from "../packages/core/src/store";
import assert from "node:assert/strict";
import { encode } from "gpt-tokenizer";
import { resolve } from "node:path";

const lines = (name: string) =>
  readFileSync("benchmarks/" + name + ".jsonl", "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((s) => JSON.parse(s));
const start = performance.now();
const { router, model } = await new Store(resolve("catalog/build")).router();
try {
  const golden = lines("golden"),
    negatives = lines("negatives");
  if (process.argv.includes("--budgets")) {
    assert.ok(model, "Both models required");
    const first = await router.find(golden[0].task);
    assert.equal(first.engine, "hybrid");
    assert.ok(performance.now() - start < 2500, "cold latency");
    const times = [];
    for (const { task } of [...golden.slice(1), ...negatives]) {
      const t = performance.now();
      const result = await router.find(task);
      times.push(performance.now() - t);
      assert.ok(encode(JSON.stringify(result)).length <= 300, "response size");
      assert.ok(process.memoryUsage().rss < 350 * 1024 * 1024, "search RSS");
    }
    assert.ok(
      times.sort((a, b) => a - b)[Math.ceil(0.95 * times.length) - 1] < 300,
      "warm p95",
    );
  }
  console.log(await metrics(router, golden, negatives));
} finally {
  await model?.close();
}
