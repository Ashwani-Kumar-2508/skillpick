import { Router } from "../packages/core/src/router";
import { fixtures } from "../test/fixtures/catalog";
import { tools } from "../packages/server/src/server";
import { read } from "../packages/core/src/store";
import { performance } from "node:perf_hooks";
const mb = () => +(process.memoryUsage().rss / 1048576).toFixed(2);
const before = mb(),
  start = performance.now();
const router = new Router(fixtures);
const first = await router.find("fixture");
const cold = performance.now() - start;
const timings = [];
for (let i = 0; i < 100; i++) {
  const t = performance.now();
  await router.find("keyword" + (i % 30), { stack: [String(i)] });
  timings.push(performance.now() - t);
}
const warm = timings.sort((a, b) => a - b)[94],
  active = mb();
const { encode } = await import("gpt-tokenizer");
const schema = encode(JSON.stringify(tools)).length,
  routerTokens = encode(read("router-skill/SKILL.md")).length,
  reply = encode(JSON.stringify(first)).length;
console.log({ cold, warm, before, active, schema, routerTokens, reply });
if (
  cold > 2500 ||
  warm > 300 ||
  active > 350 ||
  schema > 400 ||
  routerTokens + schema > 900 ||
  reply > 300
)
  process.exitCode = 1;
