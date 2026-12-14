import type { SkillRecord } from "../../core/src/schema";
import { linked } from "../../core/src/tiers";

export const groups = [
  /brainstorm|planning|writing-plans/,
  /test-driven|tdd/,
  /systematic-debug|debugging/,
  /code-review/,
  /frontend-design|design-taste/,
  /writing|humanizer/,
  /security-(review|audit)/,
  /verification-before-completion/,
];

// Prefer already selected skills. Reassign overlapping matches when another
// group would otherwise have no representative (e.g. writing-plans).
export function coverCore(
  selected: SkillRecord[],
  ranked: SkillRecord[],
  required = true,
) {
  const skills = [...selected];
  const chosen = new Set(skills.map((s) => s.id));
  const eligible = [
    ...skills,
    ...ranked.filter((s) => !chosen.has(s.id)),
  ].filter((s) => s.tier === "standard" && !linked(s));
  const matches = groups.map((g) =>
    eligible.filter((s) => g.test(s.name) || g.test(s.family)),
  );
  const owner = new Map<string, number>();
  const slots = new Map<number, SkillRecord>();
  function assign(i: number, seen: Set<string>): boolean {
    for (const s of matches[i]) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const prev = owner.get(s.id);
      if (prev === undefined || assign(prev, seen)) {
        owner.set(s.id, i);
        slots.set(i, s);
        return true;
      }
    }
    return false;
  }
  for (const [i, g] of groups.entries()) {
    if (!assign(i, new Set()) && required)
      throw Error(
        "Missing standard local core skill for " +
          g.source +
          ". Check the eligible shortlist before scoring.",
      );
  }
  for (const s of slots.values()) {
    if (chosen.has(s.id)) continue;
    let index = -1;
    for (let i = skills.length - 1; i >= 0; i--) {
      if (owner.has(skills[i].id)) continue;
      if (index === -1) index = i;
      if (skills[i].category === s.category) {
        index = i;
        break;
      }
    }
    if (index < 0) throw Error("Catalog target too small for core skills");
    skills[index] = s;
  }
  const core = groups.flatMap((_, i) =>
    slots.has(i) ? [slots.get(i)!.id] : [],
  );
  return { skills, core };
}
