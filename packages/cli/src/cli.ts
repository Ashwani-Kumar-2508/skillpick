import { Command } from "commander";
import { confirm } from "@clack/prompts";

import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";
import { Store, project, home, atomic, dist, read } from "../../core/src/store";
import { agent, agents } from "../../core/src/schema";
import { stack, sha } from "../../core/src/router";
import { serve, cards } from "../../server/src/server";
import { adapter, install, transaction } from "./adapters";
import { activate, rollback, release } from "./update";
const json = process.argv.includes("--json");
export async function run(argv: string[]) {
  const cli = new Command("skillpick").option("--json").exitOverride();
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
    const r = await fetch(release + name, {
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok) throw Error("Catalog download failed: " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  const pointer = join(home, "current");
  cli
    .command("install")
    .option(agentOpt)
    .option("--offline-bundle <path>")
    .option("--dry-run")
    .option("--yes")
    .action(async (o) => {
      const ids = selected(o.agent);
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
      else if (!existsSync(pointer)) activate(await download("offline.zip"));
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
    .action((o) => {
      const db = new Store(),
        ledger = join(home, "installed.json");
      const ids = selected(
        Object.keys(existsSync(ledger) ? JSON.parse(read(ledger)) : {}),
      );
      const repair = o.fix && ids.length ? install(ids, db) : undefined;
      print({
        node: process.execPath,
        server: join(dist, "server.js"),
        agents: ids,
        skills: db.data.skills.length,
        models: existsSync(join(db.root, "models")),
        repair,
      });
    });
  cli
    .command("update")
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
          : activate(await download("offline.zip")),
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
    const found = db.data.skills.filter(
      (s) => s.id === name || s.name === name,
    );
    if (found.length !== 1) throw Error("Unknown or ambiguous skill");
    return found[0];
  }
  for (const cmd of ["init", "pin", "unpin", "off", "use", "list"])
    cli
      .command(cmd + (["init", "list"].includes(cmd) ? "" : " <skill>"))
      .action((name: string) =>
        transaction(process.cwd(), () => {
          const data = project();
          if (cmd === "list") {
            print(data);
            return;
          }
          if (cmd !== "init") {
            const db = new Store(),
              s = resolveSkill(db, name);
            if (cmd === "use") {
              print(db.load(s.id));
              return;
            }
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
    .action((name, o) => {
      const db = new Store(),
        s = resolveSkill(db, name);
      if (o.format === "prompt") print(db.load(s.id).body);
      else if (o.format === "zip") {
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
  cli.command("telemetry <action>").action((a) => {
    const p = join(home, "telemetry"),
      batch = join(home, "pending.jsonl");
    if (a === "off" || a === "on") {
      atomic(p, a);
      if (a === "off") rmSync(batch, { force: true });
    } else if (!["status", "show"].includes(a))
      throw Error("Invalid telemetry action");
    print(
      a === "show"
        ? existsSync(batch)
          ? read(batch)
          : ""
        : existsSync(p)
          ? read(p)
          : "off",
    );
  });
  cli.command("version").action(() => print("1.0.0"));
  cli.command("serve").action(async () => {
    await serve();
  });
  if (Number(process.versions.node.split(".")[0]) < 20)
    throw Error("Node 20+ required");
  await cli.parseAsync(argv, { from: "user" });
}
