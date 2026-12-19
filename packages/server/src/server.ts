import { version as packageVersion } from "../../../package.json";
import { record } from "../../core/src/telemetry";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  ListResourcesRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { parseDocument } from "yaml";
import { linked, label } from "../../core/src/tiers";
import { join, delimiter } from "node:path";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";

import { Store, home, project, sanitize } from "../../core/src/store";
import {
  agent,
  type SkillRecord,
  type ToolRecord,
} from "../../core/src/schema";
import { stack } from "../../core/src/router";
const str = { type: "string" };
const hints = {
  type: "array",
  items: { type: "string", minLength: 1, maxLength: 80 },
  maxItems: 6,
};
const hintList = z.array(z.string().trim().min(1).max(80)).max(6).optional();
const defs = [
  [
    "find_skills",
    {
      task: str,
      context: {
        type: "object",
        properties: {
          agent: str,
          bash: { type: "boolean" },
          force: str,
          intents: hints,
          technologies: hints,
          task_type: { type: "string", minLength: 1, maxLength: 48 },
        },
        additionalProperties: false,
      },
    },
    ["task"],
  ],
  ["load_skill", { id: str, light: { type: "boolean" } }, ["id"]],
  ["read_skill_file", { id: str, path: str }, ["id", "path"]],
  ["suggest_tools", { topic: str }, ["topic"]],
  [
    "skill_feedback",
    {
      id: str,
      outcome: {
        type: "string",
        enum: ["helped", "not_helpful", "wrong_skill"],
      },
    },
    ["id", "outcome"],
  ],
] as const;
export const tools = defs.map(([name, properties, required]) => ({
  name,
  description: {
    find_skills: "Find skills for a task. For complex requests, pass context.intents in priority order with technologies per goal. Use context.technologies for shared tools. Omit secrets.",
    load_skill: "Load a guide by result ID.",
    read_skill_file: "Read a guide's supporting file.",
    suggest_tools: "Suggest tools for a topic.",
    skill_feedback: "Log a guide outcome locally.",
  }[name],
  inputSchema: {
    type: "object" as const,
    properties,
    required: [...required],
    additionalProperties: false,
  },
}));
export function cards(list: ToolRecord[], topic: string) {
  const os =
    process.platform === "win32"
      ? "win"
      : process.platform === "darwin"
        ? "mac"
        : "linux";
  return list
    .filter(
      (t) =>
        [t.name, t.id, ...t.suggest_when.asked_topics].some((w) =>
          (
            " " +
            topic.toLowerCase().replace(/[^a-z0-9]+/g, " ") +
            " "
          ).includes(" " + w.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " "),
        ) || !topic,
    )
    .slice(0, 5)
    .map((t) => {
      const exe = t.detect.command.split(" ")[0];
      const found =
        /^[\w-]+$/.test(exe) &&
        process.env.PATH?.split(delimiter).some((dir) =>
          (os === "win" ? [".cmd", ".exe", ".bat"] : [""]).some((ext) =>
            existsSync(join(dir, exe + ext)),
          ),
        );
      return {
        name: t.name,
        needs_account: t.needs_account,
        needs_api_key: t.needs_api_key,
        free: t.free_to_use,
        why: t.summary,
        install: t.install[os] || "Unsupported OS",
        setup: t.setup_per_agent,
        warnings: t.warnings,
        verify: t.verify,
        homepage: t.homepage,
        already_installed:
          exe === "manual"
            ? "Verify in the host"
            : t.id === "rtk" && found
              ? "Check identity with rtk gain"
              : !!found,
      };
    });
}
const uri = (s: SkillRecord, path = "SKILL.md") =>
  "skill://local/" +
  s.id +
  "/" +
  path.split("/").map(encodeURIComponent).join("/");
const cache = { resultType: "complete", ttlMs: 300000, cacheScope: "public" };
const capabilities = {
  tools: {},
  resources: {},
  extensions: { "io.modelcontextprotocol/skills": {} },
};
export async function serve(
  transport: import("@modelcontextprotocol/sdk/shared/transport.js").Transport = new StdioServerTransport(),
) {
  const host = agent.safeParse(process.argv[2]).data;
  const bash =
    process.platform !== "win32" ||
    !!process.env.PATH?.split(delimiter).some((d) =>
      existsSync(join(d, "bash.exe")),
    );
  const info = { name: "skillpick", version: packageVersion };
  const server = new Server(info, { capabilities });
  let active = 0;
  let db: Store | undefined,
    pending: ReturnType<Store["router"]> | undefined,
    timer: NodeJS.Timeout;
  const store = () => (db ??= new Store());
  function entry(s: SkillRecord) {
    const raw = linked(s) ? "" : store().file(s, "SKILL.md").toString();
    const yaml = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    let frontmatter: Record<string, unknown> = {
      name: s.name,
      description: s.description,
    };
    if (yaml)
      try {
        const doc = parseDocument(yaml[1]);
        if (!doc.errors.length)
          frontmatter = { ...doc.toJS({ maxAliasCount: 0 }), ...frontmatter };
      } catch {
        /* use indexed metadata */
      }
    return {
      uri: uri(s),
      frontmatter,
      _meta: { ...label(s), license: s.license, source: s.source.url },
      resources: s.files.map((f) => ({
        uri: uri(s, f.path),
        digest: "sha256:" + f.sha256,
        size: f.bytes,
      })),
    };
  }
  const custom = (method: string, fn: (p: any) => any) =>
    server.setRequestHandler(
      z.object({
        method: z.literal(method),
        params: z.record(z.string(), z.unknown()).optional(),
      }),
      (r) => fn(r.params || {}),
    );
  custom("server/discover", () => ({
    serverInfo: info,
    capabilities,
    protocolVersions: ["2026-07-28"],
  }));
  custom("skills/list", (p) => {
    const i = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(p.cursor ?? 0),
      all = store().visible();
    return {
      ...cache,
      skills: all.slice(i, i + 20).map(entry),
      ...(i + 20 < all.length ? { nextCursor: String(i + 20) } : {}),
    };
  });
  custom("skills/get", (p) => {
    const s = store()
      .visible()
      .find((x) => uri(x) === p.uri);
    if (!s) throw Error("Unknown URI");
    return { ...cache, skill: entry(s) };
  });
  server.setRequestHandler(ListResourcesRequestSchema, () => ({
    resources: [],
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (r) => {
    for (const s of store().visible())
      for (const f of s.files)
        if (uri(s, f.path) === r.params.uri) {
          const bytes = await store().content(s.id, f.path);
          return {
            contents: [
              {
                uri: r.params.uri,
                _meta: {
                  ...label(s),
                  license: s.license,
                  source: s.source.url,
                },
                ...(f.path.endsWith(".md")
                  ? { text: bytes.toString(), mimeType: "text/markdown" }
                  : { blob: bytes.toString("base64") }),
              },
            ],
          };
        }
    throw Error("Unknown resource");
  });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
  const string = z.string().min(1);
  async function call(name: string, args: unknown) {
    switch (name) {
      case "find_skills": {
        const { task, context } = z
          .object({
            task: string,
            context: z
              .object({
                agent: agent.optional(),
                bash: z.boolean().optional(),
                force: string.optional(),
                intents: hintList,
                technologies: hintList,
                task_type: z.string().trim().min(1).max(48).optional(),
              })
              .strict()
              .optional(),
          })
          .strict()
          .parse(args);
        active++;
        clearTimeout(timer);
        try {
          const { router } = await (pending ??= store()
            .router()
            .catch((e) => {
              pending = undefined;
              throw e;
            }));
          const start = Date.now();
          const reply = await router.find(task, {
            ...project(),
            bash,
            ...context,
            agent: host ?? context?.agent,
            stack: stack(process.cwd()),
          });
          if (reply.results.length)
            void record({
              action: "find",
              agent: host ?? context?.agent ?? "unknown",
              skill_id: reply.results[0].id,
              engine: reply.engine,
              latency_ms: Date.now() - start,
            });
          if (Buffer.byteLength(JSON.stringify(reply)) > 300) {
            const { encode } = await import("gpt-tokenizer");
            const compact = { ...reply, results: [...reply.results] };
            while (
              compact.results.length &&
              encode(JSON.stringify(compact)).length > 300
            )
              compact.results.pop();
            return compact;
          }
          return reply;
        } finally {
          if (--active === 0) {
            timer = setTimeout(async () => {
              const old = pending;
              pending = undefined;
              await (await old?.catch(() => undefined))?.model?.close();
            }, 600000);
            timer.unref();
          }
        }
      }
      case "load_skill": {
        const p = z
          .object({ id: string, light: z.boolean().optional() })
          .strict()
          .parse(args);
        return store().loadSkill(p.id, p.light);
      }
      case "read_skill_file": {
        const p = z.object({ id: string, path: string }).strict().parse(args);
        const db = store(),
          s = db.skill(p.id),
          text = sanitize((await db.content(p.id, p.path)).toString());
        return s.tier === "standard"
          ? text
          : { ...label(s), license: s.license, source: s.source.url, text };
      }
      case "suggest_tools":
        return cards(
          store().data.tools,
          z.object({ topic: string }).strict().parse(args).topic,
        );
      case "skill_feedback": {
        const p = z
          .object({
            id: string,
            outcome: z.enum(["helped", "not_helpful", "wrong_skill"]),
          })
          .strict()
          .parse(args);
        store().skill(p.id);
        mkdirSync(join(home, "logs"), { recursive: true });
        appendFileSync(
          join(home, "logs/feedback.jsonl"),
          JSON.stringify(p) + "\n",
        );
        void record({ action: "feedback", skill_id: p.id, outcome: p.outcome });
        return { saved: true };
      }
      default:
        throw Error("Unknown tool");
    }
  }
  server.setRequestHandler(CallToolRequestSchema, async (r) => {
    try {
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(await call(r.params.name, r.params.arguments)),
          },
        ],
      };
    } catch {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Request failed. Check arguments and run skillpick doctor.",
          },
        ],
      };
    }
  });
  server.onerror = () => console.error("MCP transport error");
  await server.connect(transport);
  return server;
}
if (/[\\/]server\.(?:ts|js)$/.test(process.argv[1] || "")) void serve();
