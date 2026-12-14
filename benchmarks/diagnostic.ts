import { sha } from "../packages/core/src/router";
import type { SkillRecord } from "../packages/core/src/schema";
import { visible } from "../packages/core/src/tiers";
import type { Result } from "../packages/pipeline/src/validation";

export function sample(
  skills: SkillRecord[],
  rows: Result[],
  positives = 50,
  negatives = 25,
  exclude: { family: string; task: string }[] = [],
) {
  const labels = new Map(rows.map((x) => [x.id, x]));
  const normalize = (t: string) => t.toLowerCase().trim().replace(/\s+/g, " ");
  const families = new Set(exclude.map((x) => x.family)),
    tasks = new Set(exclude.map((x) => normalize(x.task)));
  const candidates = skills
    .filter((s) => visible(s, false))
    .map((s) => ({ s, key: sha("m8-v1/" + s.id) }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const out: {
    id: string;
    family: string;
    task: string;
    positive: boolean;
    split: "tune" | "compare" | "fresh";
  }[] = [];
  for (const { s, key } of candidates) {
    if (families.has(s.family)) continue;
    const row = labels.get(s.id);
    if (!row) throw Error("Missing evaluation for " + s.id);
    const i = out.length;
    const split = exclude.length
      ? "fresh"
      : i < positives + negatives
        ? "tune"
        : "compare";
    const positive = i % (positives + negatives) < positives;
    const pool = positive ? row.should_trigger : row.should_not_trigger;
    const task = pool[parseInt(key.slice(0, 8), 16) % pool.length];
    const normalized = normalize(task);
    if (tasks.has(normalized)) continue;
    tasks.add(normalized);
    families.add(s.family);
    out.push({ id: s.id, family: s.family, task, positive, split });
    if (out.length === (exclude.length ? 1 : 2) * (positives + negatives))
      return out;
  }
  throw Error("Insufficient distinct skill families or tasks");
}

type Observation = {
  positive: boolean;
  id: string;
  family: string;
  ms: number;
  results: { id: string; family: string }[];
};
export function summary(rows: Observation[]) {
  const g = rows.filter((x) => x.positive),
    n = rows.filter((x) => !x.positive);
  const times = rows
    .slice(1)
    .map((x) => x.ms)
    .sort((a, b) => a - b);
  const hits = g.filter((x) => x.results[0]?.id === x.id).length;
  const attempted = g.filter((x) => x.results.length).length;
  return {
    positives: g.length,
    negatives: n.length,
    hit1: hits / g.length,
    hit3:
      g.filter((x) => x.results.some((y) => y.id === x.id)).length / g.length,
    family1:
      g.filter((x) => x.results[0]?.family === x.family).length / g.length,
    positiveCoverage: attempted / g.length,
    positivePrecision: attempted ? hits / attempted : null,
    targetFalseHit:
      n.filter((x) => x.results.some((y) => y.id === x.id)).length / n.length,
    p50ms: times[Math.ceil(times.length * 0.5) - 1],
    p95ms: times[Math.ceil(times.length * 0.95) - 1],
  };
}

export const candidate = { threshold: 0.35, rerankLimit: 3, adaptive: false };

export function profileFor(args: string[]) {
  if (args.includes("--candidate") && args.includes("--adaptive"))
    throw Error("Choose one routing profile");
  if (args.includes("--candidate"))
    return { profile: "candidate", tuning: candidate };
  if (args.includes("--adaptive"))
    return {
      profile: "adaptive",
      tuning: { threshold: 0.56, rerankLimit: 4, adaptive: true },
    };
  return {
    profile: "baseline",
    tuning: { threshold: 0.56, rerankLimit: 20, adaptive: false },
  };
}
