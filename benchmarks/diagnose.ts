import { resolve, join } from "node:path";
import { readdirSync } from "node:fs";
import { Store, read, atomic } from "../packages/core/src/store";
import { sha } from "../packages/core/src/router";
import { sample, summary, profileFor } from "./diagnostic";
const { profile, tuning } = profileFor(process.argv);

const store = new Store(resolve("catalog/build"), () => false);
const work = resolve("catalog/.work"),
  dir = join(work, "evals/done");
const additional = process.argv.includes("--additional");
const fresh = process.argv.includes("--fresh") || additional;
function selectTasks() {
  const rows = readdirSync(dir)
    .filter((x) => /^batch-\d{3}\.json$/.test(x))
    .flatMap((x) => JSON.parse(read(join(dir, x))).results);
  const original = sample(store.data.skills, rows);
  if (!fresh) return original;
  const previous = sample(store.data.skills, rows, 150, 50, original);
  return additional
    ? sample(store.data.skills, rows, 150, 50, [...original, ...previous])
    : previous;
}
const tasks = selectTasks();
const name = profile + (additional ? "-additional" : fresh ? "-fresh" : "");
const catalog = sha(read(join(store.root, "manifest.json")));
const families = new Map(store.data.skills.map((s) => [s.id, s.family]));
const start = performance.now();
let peakMiB = 0,
  coldMs = 0;
const { router, model } = await store.router(resolve("dist"), tuning);
try {
  if (!model)
    throw Error(
      "Hybrid models unavailable. Run pnpm runtime and verify catalog/build/models.",
    );
  const output: Array<
    Omit<(typeof tasks)[number], "task"> & {
      hash: string;
      ms: number;
      reranked: number;
      results: { id: string; family: string; confidence: number }[];
    }
  > = [];
  console.error(
    "Existing evaluation diagnostic only. Negatives exclude one skill. Profile " +
      profile,
  );
  let reranked = 0;
  const rank = model.rank;
  model.rank = async (q, text) => {
    reranked++;
    return rank(q, text);
  };
  for (const [i, x] of tasks.entries()) {
    reranked = 0;
    const before = performance.now();
    const reply = await router.find(x.task);
    const ms = performance.now() - before;
    if (!i) coldMs = performance.now() - start;
    peakMiB = Math.max(peakMiB, process.memoryUsage().rss / 1048576);
    if (reply.engine !== "hybrid")
      throw Error("Unexpected engine " + reply.engine);
    const results = reply.results.map((r) => ({
      id: r.id,
      family: families.get(r.id)!,
      confidence: r.confidence,
    }));
    const { task, ...label } = x;
    output.push({ ...label, hash: sha(task), ms, reranked, results });
    if ((i + 1) % 5 === 0) {
      const elapsed = (performance.now() - start) / 1000;
      console.error(
        i +
          1 +
          "/" +
          tasks.length +
          " ETA " +
          Math.round((elapsed * (tasks.length - i - 1)) / (i + 1)) +
          "s",
      );
      atomic(
        join(work, "m8", name + ".json"),
        JSON.stringify(
          {
            catalog,
            profile,
            tuning,
            fresh,
            additional,
            coldMs,
            peakMiB,
            processPeakMiB: process.resourceUsage().maxRSS / 1024,
            output,
          },
          null,
          2,
        ),
      );
    }
    if (!fresh && (i === tasks.length / 2 - 1 || i === tasks.length - 1))
      console.log(x.split, summary(output.filter((y) => y.split === x.split)));
  }
  if (fresh) console.log("fresh", summary(output));
  console.log({
    coldMs,
    peakMiB,
    processPeakMiB: process.resourceUsage().maxRSS / 1024,
  });
  console.log(
    "Rerank calls",
    output.reduce((n, x) => n + x.reranked, 0),
  );
} finally {
  await model?.close();
}
