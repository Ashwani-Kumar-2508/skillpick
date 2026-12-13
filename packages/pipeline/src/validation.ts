import type { Input } from "./evals";

const labels = ["should_trigger", "should_not_trigger"] as const;
export type Result = {
  id: string;
  should_trigger: string[];
  should_not_trigger: string[];
};
export type Issue = {
  rule: string;
  detail: string;
  id?: string;
  field?: string;
  prompt?: unknown;
};
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const words = (p: string) =>
  p
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function inspect(data: unknown, batch: string, skills: Input[]) {
  const issues: Issue[] = [],
    rows: Result[] = [];
  const report = { issues, rows };
  function keys(
    value: Record<string, unknown>,
    expected: string[],
    id?: string,
  ) {
    for (const key of Object.keys(value))
      if (!expected.includes(key))
        issues.push({ rule: "extra-key", detail: "Unexpected key " + key, id });
  }
  if (!object(data)) {
    issues.push({ rule: "object", detail: "Expected a JSON object" });
    return report;
  }
  keys(data, ["batch", "results"]);
  if (data.batch !== batch)
    issues.push({ rule: "batch", detail: "Expected batch string " + batch });
  if (!Array.isArray(data.results)) {
    issues.push({ rule: "results", detail: "Expected results array" });
    return report;
  }
  const seen = new Set<string>();
  for (const [i, row] of data.results.entries()) {
    if (!object(row)) {
      issues.push({
        rule: "row",
        detail: "Expected object at results[" + i + "]",
      });
      continue;
    }
    const id = typeof row.id === "string" ? row.id : "";
    const skill = skills.find((s) => s.id === id);
    keys(row, ["id", ...labels], id);
    if (!skill)
      issues.push({
        rule: "unknown-id",
        detail: "Expected input ID at results[" + i + "]",
        id,
      });
    if (seen.has(id))
      issues.push({
        rule: "duplicate-id",
        detail: "Repeated ID at results[" + i + "]",
        id,
      });
    seen.add(id);
    const clean: Result = { id, should_trigger: [], should_not_trigger: [] };
    const prompts = new Map<string, string>();
    for (const label of labels) {
      const list = row[label];
      if (!Array.isArray(list) || list.length !== 10)
        issues.push({
          rule: "count",
          detail:
            "Expected 10 strings, got " +
            (Array.isArray(list) ? list.length : "non-array"),
          id,
          field: label,
        });
      if (!Array.isArray(list)) continue;
      for (const [j, prompt] of list.entries()) {
        const field = label + "[" + j + "]";
        const fail = (rule: string, detail: string) =>
          issues.push({ rule, detail, id, field, prompt });
        if (typeof prompt !== "string") {
          fail("type", "Expected string");
          continue;
        }
        const trimmed = prompt.trim();
        const p = trimmed.includes("`")
          ? trimmed
          : trimmed
              .replace(/[ \t]+(?=\r?\n)/g, "")
              .replace(/[“”]/g, '"')
              .replace(/[‘’]/g, "'");
        clean[label].push(p);
        const n = p.split(/\s+/).length;
        if (n < 5 || n > 50) fail("length", "Expected 5–50 words, got " + n);
        if (/https?:/i.test(p)) fail("url", "Contains http: or https:");
        if (/\d{9}/.test(p))
          fail("long-number", "Contains nine consecutive digits");
        if (/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(p))
          fail("email", "Contains an email address");
        if (
          /(?:api[ _-]?key|password|secret[ _-]?token)["']?\s*[:=]\s*\S/i.test(
            p,
          )
        )
          fail("credential", "Contains a credential assignment");
        if (!/[a-z]/i.test(p))
          fail("letter", "Expected at least one ASCII letter");
        const norm = p.replace(/\s+/g, " ");
        if (
          skill &&
          words(skill.name) &&
          (" " + words(p) + " ").includes(" " + words(skill.name) + " ")
        )
          fail("skill-name", "Contains skill name " + skill.name);
        if (skill && p.toLowerCase().includes(skill.id.toLowerCase()))
          fail("skill-id", "Contains skill ID " + skill.id);
        if (prompts.has(norm))
          fail("duplicate", "Repeats " + prompts.get(norm));
        else prompts.set(norm, field);
      }
    }
    rows.push(clean);
  }
  for (const { id } of skills)
    if (!seen.has(id))
      issues.push({ rule: "missing-id", detail: "Missing result", id });
  return report;
}
export class ValidationError extends Error {}
export function validate(data: unknown, batch: string, skills: Input[]) {
  const { rows, issues } = inspect(data, batch, skills);
  if (issues.length) throw new ValidationError(JSON.stringify(issues));
  return rows;
}
