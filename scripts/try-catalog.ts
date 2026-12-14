import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";

// Exercise the operator's local build without activating it in a user home.
const queries = process.argv
  .slice(2)
  .map((x) => x.trim())
  .filter(Boolean);
if (!queries.length) throw Error("Supply one or more quoted tasks");
const start = performance.now();
const store = new Store(resolve("catalog/build"), () => false);
const { router, model } = await store.router(resolve("dist"));
try {
  if (!model)
    throw Error(
      "Hybrid models unavailable. Check dist and catalog/build/models.",
    );
  for (const [i, task] of queries.entries()) {
    const before = performance.now();
    const reply = await router.find(task);
    console.log(
      JSON.stringify(
        {
          task,
          ...reply,
          queryMs: Math.round(performance.now() - before),
          ...(i === 0
            ? {
                startupThroughFirstReplyMs: Math.round(
                  performance.now() - start,
                ),
              }
            : {}),
          rssMiB: Math.round(process.memoryUsage().rss / 1048576),
          processPeakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
        },
        null,
        2,
      ),
    );
  }
} finally {
  await model?.close();
}
