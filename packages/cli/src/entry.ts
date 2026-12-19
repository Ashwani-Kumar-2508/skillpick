#!/usr/bin/env node
import { run } from "./cli";
import pc from "picocolors";
const json = process.argv.includes("--json");
run(process.argv.slice(2)).catch((e) => {
  process.exitCode = 1;
  const error =
    !json && e.code === "ENOENT" && /[\\/]\.skillpick[\\/]current$/.test(e.path)
      ? "No active catalog. Run skillpick update, then skillpick doctor."
      : !json && e.code === "ENOSPC"
        ? "Out of disk space. Free space and retry the command."
        : !json && (e.code === "EACCES" || e.code === "EPERM")
          ? "Permission denied. Check access to the catalog and assistant settings, then retry as the same user."
          : String(e.message).split("\n")[0];
  console.error(json ? JSON.stringify({ error }) : pc.red(error));
});
