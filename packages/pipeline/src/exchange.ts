import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { read } from "../../core/src/store";
import { sha } from "../../core/src/router";
import { batches, validate, local, type Input } from "./evals";

const input = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  family: z.string(),
  body: z.string(),
});
export function prepared(dir: string): Input[] {
  const path = join(dir, "inputs.json");
  return existsSync(path) ? input.array().parse(JSON.parse(read(path))) : [];
}
const groupName = (n: number) =>
  "batch-" + String(n + 1).padStart(3, "0") + ".json";
const files = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".json")) : [];
export function status(dir: string, skills = prepared(dir)) {
  const pending = new Set(files(join(dir, "todo")));
  const invalid = new Set(files(join(dir, "invalid")));
  const sources = { agent: 0, local: 0, template: 0 };
  let done = 0;
  for (let i = 0; i < Math.ceil(skills.length / 20); i++)
    pending.add(groupName(i));
  for (const name of files(join(dir, "done"))) {
    try {
      if (!/^batch-\d{3}\.json$/.test(name)) throw Error();
      const batch = name.slice(6, 9),
        n = Number(batch) - 1,
        group = skills.slice(n * 20, n * 20 + 20);
      if (n < 0 || !group.length) throw Error();
      const data = read(join(dir, "done", name));
      const rows = validate(JSON.parse(data), batch, group);
      const path = join(dir, "source", name),
        tag = existsSync(path) ? JSON.parse(read(path)) : {};
      const mode = tag.hash === sha(data) ? tag.mode : "agent";
      const labels = rows.map((r) =>
        z
          .enum(["local", "agent", "template"])
          .parse(typeof mode === "string" ? mode : mode[r.id]),
      );
      for (const label of labels) sources[label]++;
      done++;
      pending.delete(name);
      invalid.delete(name);
    } catch {
      invalid.add(name);
    }
  }
  return { todo: pending.size, done, invalid: invalid.size, sources };
}
export function evalOptions(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      local: { type: "boolean" },
      template: { type: "boolean" },
      yes: { type: "boolean" },
      "max-batches": { type: "string" },
    },
  });
  if (values.local && values.template)
    throw Error("Choose only one fallback mode.");
  if (!values.local && (values.yes || values["max-batches"] !== undefined))
    throw Error("--yes and --max-batches require --local.");
  const raw = values["max-batches"] ?? "5";
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
    throw Error("--max-batches requires a positive integer.");
  return {
    mode: values.local ? "local" : values.template ? "template" : undefined,
    max: Number(raw),
    yes: !!values.yes,
  };
}
async function ask() {
  const readline = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  try {
    return /^y(es)?$/i.test(
      (await readline.question("Start this local Qwen run? [y/N] ")).trim(),
    );
  } finally {
    readline.close();
  }
}
export async function exchange(
  dir: string,
  args: string[],
  confirm = ask,
  generate = local,
) {
  const { mode, max, yes } = evalOptions(args),
    skills = prepared(dir);
  if (!skills.length)
    throw Error("No exported batches. Run pnpm pipeline first.");
  // Validate imports before reserving the local budget. Completed agent batches never count toward the cap.
  const accepted = await batches(dir, skills);
  const waiting = skills
    .filter((_, i) => i % 20 === 0 && !accepted.has(skills[i].id))
    .map((s) => skills.indexOf(s));
  const selected = mode === "local" ? waiting.slice(0, max) : waiting;
  if (!mode || !selected.length) return status(dir, skills);
  if (mode === "local") {
    const count = selected.reduce(
      (n, i) => n + Math.min(20, skills.length - i),
      0,
    );
    const minutes = Math.ceil((count * 640) / 3.98 / 60);
    console.error(
      "Qwen estimate for " +
        selected.length +
        " batch(es), " +
        count +
        " skills: " +
        minutes +
        " minutes at 3.98 tokens/s assuming 640 output tokens per skill. Retries and prompt processing can increase this.",
    );
    if (!yes && !(await confirm())) {
      console.error("Local run cancelled.");
      return status(dir, skills);
    }
  }
  await batches(
    dir,
    skills,
    mode,
    generate,
    undefined,
    new Set(selected.map((i) => i / 20)),
  );
  return status(dir, skills);
}
