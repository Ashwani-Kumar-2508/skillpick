import { fetchPreviewModels } from "./preview-models-download";
import { version } from "../../../package.json";
import { telemetry } from "../../core/src/telemetry";
import { Command, CommanderError } from "commander";
import { downloadFile, progress } from "./download";
import { confirm, multiselect, isCancel } from "@clack/prompts";

import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";
import {
  Store,
  project,
  home,
  atomic,
  dist,
  read,
  researchEnabled,
} from "../../core/src/store";
import { agent, agents } from "../../core/src/schema";
import { stack, sha } from "../../core/src/router";
import { serve, cards } from "../../server/src/server";
import { adapter, install, transaction } from "./adapters";
import { activate, rollback, release, preview } from "./update";
const json = process.argv.includes("--json");
export async function run(argv: string[]) {
  const cli = new Command("skillpick")
    .description("Find local skills for coding agents")
    .option("--json", "write machine-readable output")
    .version(version)
    .exitOverride();
  const print = (x: unknown) =>
    console.log(
      json
        ? JSON.stringify(x)
        : typeof x === "string"
          ? x
          : JSON.stringify(x, null, 2),
    );
  const agentOpt = "--agent <id...>";
  const selected = (xs: string[] = []) => xs.map((x) => agent.parse(x));
  async function download(name: string) {
    return downloadFile(
      release + name,
      name,
      name === "manifest.json" ? 64 * 1024 ** 2 : 1024 ** 3,
    );
  }
  async function onlineCatalog(light = false) {
    const bundle = await download("offline.zip");
    progress("Verifying catalog before activation…");
    const id = activate(bundle);
    if (preview && !light) await fetchPreviewModels(join(home, "versions", id));
    return id;
  }
  const pointer = join(home, "current");
  const temporary = /(?:^|[\\/])_npx[\\/]/i.test(dist);
  function requireStablePath() {
    if (temporary)
      throw Error(
        "Install with npm install -g @piyush01singh/skillpick@latest before connecting assistants. Temporary npx paths can expire.",
      );
  }
  cli
    .command("setup")
    .description("Prepare local search and optionally connect assistants")
    .option(agentOpt)
    .option("--light", "skip optional preview model downloads")
    .option("--yes", "use only the assistants explicitly selected")
    .action(async (o) => {
      let ids = selected(o.agent);
      const interactive =
        !json && !o.yes && process.stdin.isTTY && process.stdout.isTTY;
      const existing = existsSync(pointer);
      const detected = agents.filter((id) => adapter(id).detect());
      if (ids.length) requireStablePath();
      if (interactive) {
        console.error(
          existing
            ? "Reusing the installed catalog."
            : "Download the verified catalog from GitHub (~31 MB in preview.3).",
        );
        if (preview && !o.light)
          console.error(
            "Missing models from Hugging Face may add ~59 MB. Allow extra disk space for unpacking and backups.",
          );
        if (temporary)
          console.error(
            "Temporary npm run: search only. Install globally for assistant connections.",
          );
        if (!temporary && !ids.length) {
          const choice = await multiselect({
            message: "Connect assistants (leave empty for search only)",
            required: false,
            options: agents.map((id) => ({
              value: id,
              label: id,
              hint: detected.includes(id) ? "detected" : undefined,
            })),
          });
          if (isCancel(choice)) return;
          ids = choice;
        }
        if (
          (await confirm({
            message: ids.length
              ? "Set up search and update user settings for " +
                ids.join(", ") +
                "?"
              : "Set up local search only?",
          })) !== true
        )
          return;
      }
      if (!existing) await onlineCatalog(o.light);
      const db = new Store();
      if (existing && preview && !o.light) await fetchPreviewModels(db.root);
      progress("Initializing local search…");
      const { router, model } = await db.router();
      const query = "Create a GitHub Actions workflow for CI and CD";
      try {
        const example = await router.find(query, {});
        const connection = ids.length ? install(ids, db) : undefined;
        print({
          skills: db.data.skills.length,
          models: !!model,
          detected,
          agents: ids,
          connection,
          query,
          example,
        });
        if (!json) {
          console.error("Example search complete (" + example.engine + ").");
          if (example.engine === "keyword-only")
            console.error("Run skillpick update to add verified models.");
          if (ids.length)
            console.error(
              "Restart connected assistants. Disconnect with skillpick uninstall --agent " +
                ids.join(" ") +
                " --keep-data.",
            );
          console.error(
            "Check with skillpick doctor. Run skillpick update to refresh, or skillpick rollback if a previous catalog exists.",
          );
        }
      } finally {
        await model?.close();
      }
    });
  cli
    .command("install")
    .option(agentOpt)
    .option("--offline-bundle <path>")
    .option("--dry-run")
    .option("--yes")
    .action(async (o) => {
      const ids = selected(o.agent);
      if (!o.dryRun) requireStablePath();
      if (o.dryRun && !existsSync(pointer)) {
        print({
          agents: ids.length
            ? ids
            : agents.filter((id) => adapter(id).detect()),
          needsCatalog: true,
        });
        return;
      }
      if (o.offlineBundle && !o.dryRun) activate(readFileSync(o.offlineBundle));
      else if (!existsSync(pointer)) await onlineCatalog();
      const result = install(ids, new Store(), false, o.dryRun);
      if (!o.dryRun && !existsSync(join(home, "telemetry"))) {
        const yes =
          !o.yes &&
          !json &&
          process.stdin.isTTY &&
          (await confirm({
            message: "Share anonymous usage statistics?",
            initialValue: false,
          })) === true;
        atomic(join(home, "telemetry"), yes ? "on" : "off");
      }
      print(result);
    });
  cli
    .command("uninstall")
    .option(agentOpt)
    .option("--keep-data")
    .action((o) => {
      const result = install(selected(o.agent), undefined, true);
      if (
        !o.keepData &&
        existsSync(join(home, "installed.json")) &&
        read(join(home, "installed.json")) === "{}"
      ) {
        for (const name of [
          "current",
          "previous",
          "versions",
          "runtime",
          "cache",
          "logs",
          "telemetry",
          "pending.jsonl",
        ])
          rmSync(join(home, name), { recursive: true, force: true });
      }
      print(result);
    });
  cli
    .command("doctor")
    .option("--fix")
    .action(async (o) => {
      const db = new Store(),
        ledger = join(home, "installed.json");
      const ids = selected(
        Object.keys(existsSync(ledger) ? JSON.parse(read(ledger)) : {}),
      );
      if (o.fix && ids.length) requireStablePath();
      const repair = o.fix && ids.length ? install(ids, db) : undefined;
      const { model } = await db.router();
      const ready = !!model;
      await model?.close();
      print({
        node: process.execPath,
        server: join(dist, "server.js"),
        agents: ids,
        skills: db.data.skills.length,
        models: ready,
        engine: ready ? "hybrid" : "keyword-only",
        repair,
      });
    });
  cli
    .command("update")
    .option("--light", "skip optional preview model downloads")
    .option("--check")
    .action(async (o) =>
      print(
        o.check
          ? {
              available:
                !existsSync(pointer) ||
                sha(Buffer.from(await download("manifest.json"))) !==
                  read(pointer),
            }
          : await onlineCatalog(o.light),
      ),
    );
  cli.command("rollback").action(() => print(rollback()));
  cli.command("search <query...>").action(async (q: string[]) => {
    const { router, model } = await new Store().router();
    try {
      print(
        await router.find(q.join(" "), {
          ...project(),
          stack: stack(process.cwd()),
        }),
      );
    } finally {
      await model?.close();
    }
  });
  function resolveSkill(db: Store, name: string) {
    const found = db.visible().filter((s) => s.id === name || s.name === name);
    if (found.length !== 1) throw Error("Unknown or ambiguous skill");
    return found[0];
  }
  cli.command("pack <action> <name>").action((action, name) => {
    if (
      name !== "security-research" ||
      !["enable", "disable", "status"].includes(action)
    )
      throw Error("Use pack enable, disable or status security-research");
    const flag = join(home, "security-research.enabled");
    if (action === "enable") atomic(flag, "enabled");
    if (action === "disable") rmSync(flag, { force: true });
    print({ pack: name, enabled: researchEnabled() });
  });
  cli.command("use <skill>").action(async (name) => {
    const db = new Store();
    print(await db.loadSkill(resolveSkill(db, name).id));
  });
  for (const cmd of ["init", "pin", "unpin", "off", "list"])
    cli
      .command(cmd + (["init", "list"].includes(cmd) ? "" : " <skill>"))
      .action((name: string) =>
        transaction(process.cwd(), () => {
          const data = project();
          if (cmd === "list") {
            if (existsSync(pointer)) {
              const known = new Set(new Store().data.skills.map((s) => s.id));
              for (const id of [...data.pinned, ...data.blocked])
                if (!known.has(id))
                  console.error("Unknown skill retained: " + id);
            }
            print(data);
            return;
          }
          if (cmd !== "init") {
            const db = new Store(),
              s = resolveSkill(db, name);

            data.pinned = data.pinned.filter((x) => x !== s.id);
            data.blocked = data.blocked.filter((x) => x !== s.id);
            if (cmd === "pin") data.pinned.push(s.id);
            if (cmd === "off") data.blocked.push(s.id);
          }
          data.stack_signature = sha(JSON.stringify(stack(process.cwd())));
          data.pinned.sort();
          data.blocked.sort();
          atomic(
            join(process.cwd(), ".skillpick.lock"),
            JSON.stringify(
              Object.fromEntries(Object.entries(data).sort()),
              null,
              2,
            ) + "\n",
          );
          print(data);
        }),
      );
  cli
    .command("tools [topic...]")
    .action((t) => print(cards(new Store().data.tools, t?.join(" ") || "")));
  cli
    .command("export <skill>")
    .option("--format <format>", "prompt or zip", "prompt")
    .action(async (name, o) => {
      const db = new Store(),
        s = resolveSkill(db, name);
      if (o.format === "prompt") {
        const item = await db.loadSkill(s.id);
        print(s.tier === "standard" ? item.body : item);
      } else if (o.format === "zip") {
        const p = s.name + ".zip";
        if (existsSync(p)) throw Error("File exists");
        atomic(
          p,
          Buffer.from(
            zipSync(
              Object.fromEntries(
                s.files.map((f) => [f.path, db.file(s, f.path)]),
              ),
            ),
          ),
        );
        print(p);
      } else throw Error("Invalid format");
    });
  cli.command("cache <action>").action((a) => {
    const p = join(home, "cache");
    if (a === "clear") rmSync(p, { recursive: true, force: true });
    else if (a !== "size") throw Error("Use clear or size");
    print({
      bytes: existsSync(p)
        ? readdirSync(p, { recursive: true, encoding: "utf8" }).reduce(
            (n, k) => n + statSync(join(p, k)).size,
            0,
          )
        : 0,
    });
  });
  cli.command("telemetry <action>").action((a) => print(telemetry(a)));
  cli.command("version").action(() => print(version));
  cli.command("serve").action(async () => {
    await serve();
  });
  if (Number(process.versions.node.split(".")[0]) < 20)
    throw Error("Node 20+ required");
  try {
    await cli.parseAsync(argv, { from: "user" });
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) return;
    throw error;
  }
}
