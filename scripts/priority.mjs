import { readFileSync, writeFileSync } from "node:fs";
import { parse, stringify } from "yaml";
const get = (path) => parse(readFileSync(path, "utf8"));
const priority = get("catalog/priority-tools.yaml");
const existing = get("catalog/tools.yaml");
const sources = get("docs/tool-sources.json");
const ids = new Set(priority.map((t) => t.id));
const records = priority.map(
  ({
    repo,
    last,
    name,
    id,
    license,
    summary,
    install,
    verify,
    host,
    warning,
  }) => {
    if (!last) throw Error(name);
    const remote = host === "codex",
      brew = install.startsWith("brew "),
      cmd = remote ? "codex mcp add " + id + " --url " + install : install,
      os = brew ? ["mac"] : ["mac", "linux", "win"];
    const account = [
      "Slack",
      "Datadog",
      "AWS",
      "Stripe",
      "PostHog",
      "Snyk",
      "Google Drive",
      "Jira",
      "Linear",
      "Figma",
      "Ralph Loop",
      "Conductor",
    ].includes(name);
    const setup = host
      ? { [host]: cmd }
      : name === "Filesystem"
        ? {
            codex:
              "codex mcp add filesystem -- mcp-server-filesystem <approved-directory>",
          }
        : {};
    if (name === "EGM")
      setup["claude-code"] =
        "claude plugin marketplace add google/elephant-goldfish-model && claude plugin install egm@egm";
    const expect = host || name === "Filesystem" ? id : "version";
    const uninstall = remote
      ? "codex mcp remove " + id
      : host
        ? "Remove " + id + " using the host plugin manager."
        : install.startsWith("https")
          ? "Follow the Slack CLI removal guide."
          : install.replace("install", "uninstall");
    sources[id] = { repo, last, install: cmd };
    return {
      id,
      name,
      subtype:
        remote || name === "Filesystem"
          ? "mcp-server"
          : host
            ? "plugin"
            : "cli",
      summary,
      homepage: "https://github.com/" + repo,
      license,
      free_to_use: true,
      needs_account: account,
      needs_api_key: name === "Datadog",
      requires: {
        bash: false,
        node: install.startsWith("npm "),
        python: install.startsWith("pipx"),
        network: account,
        mcp: [],
        env_keys: [],
      },
      platforms: Object.keys(setup),
      os,
      detect: { command: host ? "manual" : id + " --version", expect },
      install: Object.fromEntries(os.map((x) => [x, cmd])),
      setup_per_agent: setup,
      verify: { command: verify, expect },
      uninstall,
      warnings: warning ? [warning] : [],
      suggest_when: {
        asked_topics: [name.toLowerCase()],
        stack_signals: [],
        paired_skill_families: [],
      },
    };
  },
);
const tools = [
  existing[0],
  ...records,
  ...existing.slice(1).filter((t) => !ids.has(t.id)),
].slice(0, 80);
if (tools.length !== 80 || new Set(tools.map((t) => t.id)).size !== 80)
  throw Error("Tool count mismatch");
writeFileSync("catalog/tools.yaml", stringify(tools));
writeFileSync(
  "docs/tool-sources.json",
  JSON.stringify(
    Object.fromEntries(tools.slice(1).map((t) => [t.id, sources[t.id]])),
    null,
    2,
  ),
);
