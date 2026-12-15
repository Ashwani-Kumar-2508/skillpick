import type { Router } from "../packages/core/src/router";
import type { SkillRecord } from "../packages/core/src/schema";
import { z } from "zod";

const text = z.string().trim().min(1);
const task = z.object({ task: text });
const golden = task.extend({ id: text, family: text });
type Golden = z.infer<typeof golden>;
type Negative = z.infer<typeof task>;

export function validateSets(
  skills: SkillRecord[],
  g: unknown[],
  n: unknown[],
) {
  if (!g.length || !n.length)
    throw Error(
      "Missing independent benchmark data. Supply benchmarks/golden.jsonl and negatives.jsonl or use pnpm benchmark:diagnostic for a non-release check.",
    );
  const positives = golden.array().parse(g),
    negatives = task.array().parse(n);
  const labels = new Map(skills.map((s) => [s.id, s.family]));
  const seen = new Set<string>();
  for (const x of [...positives, ...negatives]) {
    const key = x.task.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key))
      throw Error("Duplicate benchmark task within or across datasets");
    seen.add(key);
  }
  for (const x of positives)
    if (labels.get(x.id) !== x.family)
      throw Error("Unknown, disabled or mismatched benchmark label " + x.id);
  return { positives, negatives };
}

export async function metrics(
  r: Router,
  g: Golden[],
  n: Negative[],
  observe?: (reply: Awaited<ReturnType<Router["find"]>>, ms: number) => void,
) {
  if (!g.length || !n.length)
    throw Error("Both benchmark sets must be populated");
  async function find(query: string) {
    const start = performance.now();
    const result = await r.find(query);
    observe?.(result, performance.now() - start);
    return result.results;
  }
  let first = 0,
    three = 0,
    family = 0,
    falseHits = 0;
  for (const x of g) {
    const a = await find(x.task);
    first += +(a[0]?.id === x.id);
    three += +a.some((y) => y.id === x.id);
    family += +(r.skills.find((y) => y.id === a[0]?.id)?.family === x.family);
  }
  for (const x of n) falseHits += +!!(await find(x.task)).length;
  return {
    hit1: first / g.length,
    hit3: three / g.length,
    family1: family / g.length,
    fpr: falseHits / n.length,
  };
}
export function checkRelevance({
  precision,
  hit3,
  fpr,
}: {
  precision: number | null;
  hit3: number;
  fpr: number;
}) {
  if (precision === null || !(precision > 0.9))
    throw Error("precision must exceed 90%");
  if (!(hit3 >= 0.85))
    throw Error(
      "Expected skill must appear in the top three for at least 85% of tasks",
    );
  if (!(fpr <= 0.05))
    throw Error("At most 5% of unrelated requests may receive picks");
}
