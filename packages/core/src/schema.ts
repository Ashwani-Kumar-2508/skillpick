import { z } from "zod";
export const agents = [
  "claude-code",
  "codex",
  "antigravity",
  "gemini-cli",
  "opencode",
  "cursor",
  "copilot",
] as const;
export const agent = z.enum(agents);
export type Agent = z.infer<typeof agent>;
const str = z.string().min(1),
  list = z.array(str),
  count = z.number().int().nonnegative(),
  ratio = z.number().min(0).max(1);
export const safePart = str.regex(/^(?!\.{1,2}$)[\p{L}\p{N}_.-]+$/u);
export const id = str.refine(
  (s) =>
    s.split("/").length === 3 &&
    s.split("/").every((x) => safePart.safeParse(x).success),
);
export const license = z.enum([
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "CC0-1.0",
  "CC-BY-4.0",
  "Unlicense",
  "MPL-2.0",
]);
export const front = z
  .object({
    name: str
      .regex(/^[\p{Ll}\p{Lo}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{N}]+)*$/u)
      .refine((s) => [...s].length <= 64),
    description: str.refine((s) => [...s].length <= 1024),
    license: str.optional(),
    compatibility: str.max(500).optional(),
    metadata: z.record(z.string(), str).optional(),
    "allowed-tools": str.optional(),
  })
  .passthrough();
const bool = z.boolean(),
  requires = z.object({
    bash: bool,
    network: bool,
    python: bool,
    node: bool,
    mcp: list,
    env_keys: list,
  });
export const digest = str.regex(/^[a-f0-9]{64}$/);
export const file = z.object({
  path: str.refine(
    (p) =>
      !/[\\:\x00]/.test(p) &&
      p.split("/").every((x) => x && x !== "." && x !== ".."),
  ),
  upstream_path: str.optional(),
  sha256: digest,
  bytes: count,
});
export const tier = z.enum([
  "standard",
  "caution",
  "link-only",
  "pack:security-research",
  "excluded",
]);
export const skill = z.object({
  tier: tier.default("standard"),
  link_only: z.boolean().optional(),
  id,
  name: front.shape.name,
  description: front.shape.description,
  category: str,
  family: str,
  canonical: bool,
  alternatives: list,
  source: z.object({
    repo: str,
    path: str,
    commit: str.regex(/^[0-9a-f]{40}$/),
    url: str.url(),
  }),
  license: str,
  attribution: str,
  files: z
    .array(file)
    .min(1)
    .max(200)
    .refine(
      (fs) =>
        fs.some((f) => f.path === "SKILL.md" && f.bytes <= 204800) &&
        fs.reduce((a, f) => a + f.bytes, 0) <= 10485760,
    ),
  body_tokens: count,
  light_version_path: str.optional(),
  requires,
  compat: z
    .record(agent, z.enum(["ok", "partial", "no"]))
    .refine((x) => agents.every((a) => x[a])),
  agent_specific_refs: list,
  has_scripts: bool,
  risk: z.object({ level: z.enum(["none", "low"]), findings: list }),
  quality: z.object({
    score: ratio,
    description: ratio,
    content: ratio,
    structure: ratio,
    eval_pass_rate: ratio,
  }),
  popularity: z.object({ installs: count, stars: count, last_commit: str }),
  triggers: list,
  anti_triggers: list,
  routing: z
    .object({
      capabilities: z.array(str.max(140)).max(10),
      concepts: z.array(str.max(32)).max(32),
      examples: z.array(str.max(140)).max(6),
    })
    .optional(),
  eval_source: z.enum(["agent", "local", "template"]),
  pairs_with: list,
  next: list,
  conflicts_with: list,
  supersedes: list,
  lang: str,
  chunk_ids: list,
  version: str,
  last_verified: str,
});
export type SkillRecord = z.infer<typeof skill>;
const command = z.object({ command: str, expect: str });
export const tool = z.object({
  id: safePart,
  name: str,
  subtype: z.enum(["mcp-server", "cli", "hook", "plugin", "harness"]),
  summary: str,
  homepage: str.url(),
  license: str,
  free_to_use: bool,
  needs_account: bool,
  needs_api_key: bool,
  requires,
  platforms: list,
  os: list,
  detect: command,
  install: z.object({ win: str, mac: str, linux: str }).partial(),
  setup_per_agent: z.partialRecord(
    agent,
    z.union([str, z.record(z.string(), z.unknown())]),
  ),
  verify: command,
  uninstall: str,
  warnings: list,
  suggest_when: z.object({
    asked_topics: list,
    stack_signals: list,
    paired_skill_families: list,
  }),
});
export type ToolRecord = z.infer<typeof tool>;
export const catalog = z.object({
  schema: z.literal(1),
  skills: z.array(skill),
  tools: z.array(tool),
  core: z.array(id),
});
export type Catalog = z.infer<typeof catalog>;
export const lock = z.object({
  version: z.literal(1).default(1),
  pinned: list.default([]),
  blocked: list.default([]),
  preferred_by_family: z.record(z.string(), str).default({}),
  stack_signature: z.string().default(""),
});
