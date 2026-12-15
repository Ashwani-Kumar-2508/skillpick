import { applyEdits, modify, parse, type ParseError } from "jsonc-parser";
import { parse as toml } from "smol-toml";
import { isDeepStrictEqual } from "node:util";
import {
  existsSync,
  lstatSync,
  rmSync,
  mkdirSync,
  accessSync,
  constants,
} from "node:fs";
import { join, dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { lockSync } from "proper-lockfile";
import { atomic, dist, home, read, Store } from "../../core/src/store";
import { agents, type Agent } from "../../core/src/schema";
import { sha } from "../../core/src/router";
const paths: Record<Agent, string[]> = {
  "claude-code": [".claude", ".claude.json", "claude"],
  codex: [".agents", ".codex/config.toml", "codex"],
  antigravity: [".gemini/config", ".gemini/config/mcp_config.json", "agy"],
  "gemini-cli": [".gemini", ".gemini/settings.json", "gemini"],
  opencode: [".config/opencode", ".config/opencode/opencode.json", "opencode"],
  cursor: [".cursor", ".cursor/mcp.json", "cursor"],
  copilot: [".copilot", ".copilot/mcp-config.json", "copilot"],
};
export function adapter(id: Agent, base = homedir()) {
  const [folder, file, exe] = paths[id];
  const config = join(base, file);
  const version = () =>
    spawnSync(exe, ["--version"], {
      encoding: "utf8",
      timeout: 2000,
      windowsHide: true,
    }).stdout?.trim();
  return {
    id,
    detect: () =>
      existsSync(
        dirname(config) === base ? join(base, folder) : dirname(config),
      ) || !!version(),
    version,
    skillsDir: (project?: string) =>
      project
        ? join(project, id === "antigravity" ? ".agents" : folder, "skills")
        : join(base, folder, "skills"),
    mcpConfig: (project?: string) =>
      project
        ? join(project, id === "antigravity" ? ".agents/mcp_config.json" : file)
        : id === "opencode" && existsSync(config + "c")
          ? config + "c"
          : config,
    supportsHooks: id === "claude-code",
    restartHint: "Restart " + id + " to reload skills and MCP.",
  };
}
export function value(
  id: Agent,
  node = process.execPath,
  server = join(dist, "server.js"),
) {
  return id === "opencode"
    ? { type: "local", command: [node, server, id], enabled: true }
    : id === "copilot"
      ? { type: "local", command: node, args: [server, id], tools: ["*"] }
      : { command: node, args: [server, id] };
}
const key = (id: Agent) =>
  id === "codex" ? "mcp_servers" : id === "opencode" ? "mcp" : "mcpServers";
function decode(id: Agent, raw: string) {
  const errors: ParseError[] = [];
  const obj =
    id === "codex"
      ? toml(raw)
      : parse(raw || "{}", errors, { allowTrailingComma: true });
  if (
    errors.length ||
    !obj ||
    typeof obj !== "object" ||
    Array.isArray(obj) ||
    (key(id) in obj &&
      (!obj[key(id)] ||
        typeof obj[key(id)] !== "object" ||
        Array.isArray(obj[key(id)])))
  )
    throw Error("Invalid config for " + id);
  const item = obj[key(id)]?.skillpick;
  return item === undefined ? undefined : JSON.parse(JSON.stringify(item));
}
export function merge(id: Agent, raw: string, next: unknown, owned?: unknown) {
  const prev = decode(id, raw);
  if (isDeepStrictEqual(prev, next)) return raw;
  if (!isDeepStrictEqual(prev, owned))
    throw Error("Existing or edited skillpick entry for " + id);
  let updated: string;
  if (id === "codex") {
    updated = raw.replace(
      /^\[mcp_servers\.skillpick\][^\n]*\n(?:^(?:command|args) = .*\r?\n?){2}/m,
      "",
    );
    if (next) {
      const v = next as ReturnType<typeof value>;
      updated +=
        "\n[mcp_servers.skillpick]\ncommand = " +
        JSON.stringify(v.command) +
        "\nargs = " +
        JSON.stringify(v.args) +
        "\n";
    }
  } else
    updated = applyEdits(
      raw || "{}",
      modify(raw || "{}", [key(id), "skillpick"], next, {}),
    );
  if (!isDeepStrictEqual(decode(id, updated), next))
    throw Error("Cannot safely modify " + id);
  return updated;
}
type RecordFile = {
  path: string;
  before: string | null;
  after: string;
  config?: boolean;
  entry?: unknown;
};
type Ledger = Partial<Record<Agent, RecordFile[]>>;
const snapshot = (p: string) => (existsSync(p) ? read(p) : null);
const restore = (p: string, data: string | null) =>
  data === null ? rmSync(p, { force: true }) : atomic(p, data);
export function transaction<T>(dir: string, run: () => T) {
  mkdirSync(dir, { recursive: true });
  const release = lockSync(dir, {
    stale: 30000,
    lockfilePath: join(dir, ".skillpick-write.lock"),
  });
  try {
    return run();
  } finally {
    release();
  }
}
export function install(
  ids: Agent[],
  db: Store | undefined,
  remove = false,
  dry = false,
  base = homedir(),
  state = home,
  server = join(dist, "server.js"),
  router = join(dist, "../router-skill/SKILL.md"),
) {
  base = resolve(base);
  const ledger = join(state, "installed.json"),
    journal = join(state, "transaction.json");
  function recover() {
    if (existsSync(journal)) {
      const saved: [string, string | null][] = JSON.parse(read(journal));
      for (const [path, data] of saved.reverse()) restore(path, data);
      rmSync(journal);
    }
  }
  function run() {
    if (!dry) recover();
    const records: Ledger = JSON.parse(snapshot(ledger) || "{}");
    const changes = new Map<string, string | null>(),
      hints: string[] = [];
    const selected = ids.length
      ? [...new Set(ids)]
      : agents.filter((a) => (remove ? records[a] : adapter(a, base).detect()));
    if (!selected.length && !remove)
      throw Error("No agents detected. Select --agent explicitly.");
    for (const id of selected) {
      const a = adapter(id, base),
        old = records[id] || [],
        files: RecordFile[] = [];
      if (
        id === "antigravity" &&
        ["antigravity", "antigravity-cli"].some((d) =>
          existsSync(join(base, ".gemini", d, "skills")),
        )
      )
        hints.push("Legacy Antigravity skills found");
      const desired = new Map<string, string>();
      if (!remove) {
        desired.set(
          join(a.skillsDir(), "skillpick-router/SKILL.md"),
          read(router),
        );
        for (const sid of db!.data.core) {
          const s = db!.skill(sid);
          for (const f of s.files) {
            const bytes = db!.file(s, f.path);
            if (!Buffer.from(bytes.toString()).equals(bytes))
              throw Error("Binary native file unsupported");
            desired.set(join(a.skillsDir(), s.name, f.path), bytes.toString());
          }
        }
        desired.set(a.mcpConfig(), "");
      }
      for (const p of new Set([...old.map((f) => f.path), ...desired.keys()])) {
        let ancestor = dirname(p);
        while (ancestor !== base && ancestor !== dirname(ancestor)) {
          if (existsSync(ancestor) && lstatSync(ancestor).isSymbolicLink())
            throw Error("Linked agent directory");
          ancestor = dirname(ancestor);
        }
        if (ancestor !== base) throw Error("Unexpected agent path");
        if (existsSync(p)) {
          if (lstatSync(p).isSymbolicLink())
            throw Error("Refusing linked destination");
          accessSync(p, constants.W_OK);
        }
        const current = snapshot(p),
          prior = old.find((f) => f.path === p),
          config = prior?.config || p === a.mcpConfig(),
          entry = value(id, process.execPath, server);
        let after: string | null;
        if (desired.has(p)) {
          if (
            !prior &&
            current !== null &&
            (!config || decode(id, current) !== undefined)
          )
            throw Error("Destination already exists: " + p);
          if (prior && !config && current !== null && current !== prior.after)
            throw Error("Edited skill: " + p);
          after = config
            ? merge(
                id,
                current || "",
                entry,
                current === null ? undefined : prior?.entry,
              )
            : desired.get(p)!;
          files.push({
            path: p,
            before: prior
              ? config && current !== prior.after
                ? merge(id, current || "", undefined, prior.entry)
                : prior.before
              : current,
            after,
            config,
            entry: config ? entry : undefined,
          });
        } else if (prior && current === prior.after) after = prior.before;
        else if (config && current && prior)
          after = merge(id, current, undefined, prior.entry);
        else {
          hints.push("Preserved edited file " + p);
          continue;
        }
        if (after !== current) changes.set(p, after);
      }
      if (remove) delete records[id];
      else records[id] = files;
      hints.push(a.restartHint);
    }
    const changed = [...changes.keys()];
    if (
      !dry &&
      (changed.length || JSON.stringify(records) !== (snapshot(ledger) || "{}"))
    ) {
      changes.set(ledger, JSON.stringify(records));
      const saved = [...changes.keys()].map((p) => [p, snapshot(p)] as const);
      for (const [p, data] of saved)
        if (data !== null) atomic(join(state, "backups", sha(p + data)), data);
      atomic(journal, JSON.stringify(saved));
      try {
        for (const [p, data] of changes) restore(p, data);
        rmSync(journal);
      } catch (e) {
        recover();
        throw e;
      }
    }
    return { changed, hints };
  }
  return dry ? run() : transaction(state, run);
}
