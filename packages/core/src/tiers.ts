import type { SkillRecord } from "./schema";
export const review = "review before running scripts";
export const linked = (s: SkillRecord) =>
  s.tier === "link-only" || !!s.link_only;
export const visible = (s: SkillRecord, enabled = false) =>
  s.tier !== "excluded" && (s.tier !== "pack:security-research" || enabled);
export function label(s: SkillRecord) {
  const warning =
    s.tier === "pack:security-research"
      ? "Security research: " + review
      : s.tier === "caution" || s.risk.findings.length
        ? review
        : undefined;
  return {
    tier: s.tier,
    ...(linked(s) ? { link_only: true } : {}),
    ...(warning ? { warning } : {}),
  };
}
export function priority(s: SkillRecord) {
  return s.tier === "standard" ? 0 : s.tier === "caution" ? 2 : 1;
}
