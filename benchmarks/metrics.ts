import type { Router } from "../packages/core/src/router";
export async function metrics(
  r: Router,
  g: { task: string; id: string; family: string }[],
  n: { task: string }[],
) {
  if (!g.length || !n.length)
    throw Error("Both benchmark sets must be populated");
  let first = 0,
    three = 0,
    family = 0,
    falseHits = 0;
  for (const x of g) {
    const { results: a } = await r.find(x.task);
    first += +(a[0]?.id === x.id);
    three += +a.some((y) => y.id === x.id);
    family += +(r.skills.find((y) => y.id === a[0]?.id)?.family === x.family);
  }
  for (const x of n) falseHits += +!!(await r.find(x.task)).results.length;
  return {
    hit1: first / g.length,
    hit3: three / g.length,
    family1: family / g.length,
    fpr: falseHits / n.length,
  };
}
