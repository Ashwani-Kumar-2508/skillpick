import { dirname } from "node:path";
import { readdirSync } from "node:fs";
import { license, type SkillRecord } from "../../core/src/schema";
import { read, guarded } from "../../core/src/store";
import { Rejected } from "./security";
import type { Source } from "./build";
export const defensive =
  /detect|monitor|audit|defens|incident-response|hardening|forensic|log-analysis|compliance|remediat|governance|backup/i;
export function classifyTier(
  src: Source,
  dir: string,
  name: string,
  declared: string | undefined,
  issues: string[],
  fixture: boolean,
) {
  let effective = declared || src.license || "Unknown";
  let uncertain =
    !!src.forceLink ||
    !license.safeParse(src.license).success ||
    (!fixture && !src.notice) ||
    (!!declared && declared !== src.license);
  for (let current = dir; current !== src.root; current = dirname(current)) {
    if (current === dirname(current)) throw new Rejected("unsafe-path");
    const licenses = readdirSync(current).filter((x) =>
      /^licen[sc]e(?:$|\.)/i.test(x),
    );
    if (!licenses.length) continue;
    for (const file of licenses) {
      try {
        const local = read(guarded(current, file)).trim();
        if (local === src.notice?.trim() || local === src.license) continue;
        const spdx =
          local.match(/^SPDX-License-Identifier:\s*([\w.-]+)\s*$/im)?.[1] ||
          local;
        if (spdx === src.license) continue;
        effective =
          spdx.length < 64 && !spdx.includes("\n")
            ? spdx
            : "Unclear nested license";
        uncertain = true;
      } catch {
        effective = "Unclear nested license";
        uncertain = true;
      }
    }
    break;
  }
  const research =
    src.category === "defense" ||
    /security-research|threat-analysis|incident-response/.test(name);
  if (src.category === "defense" && !defensive.test(name))
    throw new Rejected("restricted-content");
  const tier: SkillRecord["tier"] = research
    ? "pack:security-research"
    : uncertain
      ? "link-only"
      : issues.length
        ? "caution"
        : "standard";
  return { license: effective, tier, link_only: uncertain };
}
export class Samples {
  private rows = new Map<string, string[]>();
  add(reason: string, repo: string, path: string, error?: Rejected) {
    const rows = this.rows.get(reason) ?? [];
    if (rows.length >= 10) return;
    const safe = (s: string) =>
      s.replace(/[|\r\n<>\x60\p{Cf}\[\]]/gu, " ").slice(0, 180);
    const line = error?.line || "n/a";
    const sensitive = [
      "unicode",
      "persistence",
      "gitleaks",
      "secret",
      "credentials",
      "shell",
      "offensive",
      "evaluation",
      "fetch",
      "injection",
      "restricted-content",
    ].includes(reason);
    const match = sensitive
      ? "[redacted " + reason + "]"
      : safe(error?.match || reason);
    rows.push(
      "| " +
        safe(repo) +
        " | " +
        safe(path) +
        " | " +
        line +
        " | " +
        match +
        " |",
    );
    this.rows.set(reason, rows);
  }
  render(
    note = "Current build. Up to ten distinct rejected candidates per reason. Sensitive lines are redacted.",
  ) {
    return (
      "# Exclusion samples\n\n" +
      note +
      "\n\n" +
      [...this.rows.entries()]
        .map(
          ([k, rows]) =>
            "## " +
            k +
            "\n\n| Repository | Path | Line | Match |\n| --- | --- | --- | --- |\n" +
            rows.join("\n"),
        )
        .join("\n\n") +
      "\n"
    );
  }
}
export function shortfall(
  quotas: Record<string, number>,
  rows: { s: SkillRecord }[],
  target: number,
) {
  const lines = [
    "Eligible " + rows.length + " of " + target,
    "Category | Target | Eligible | Missing",
  ];
  for (const [key, n] of Object.entries(quotas)) {
    const count = rows.filter((x) => x.s.category === key).length,
      goal = Math.round((n * target) / 1200);
    lines.push([key, goal, count, Math.max(0, goal - count)].join(" | "));
  }
  return lines.join("\n");
}
