#!/usr/bin/env node
import { run } from "./cli";
import pc from "picocolors";
const json = process.argv.includes("--json");
run(process.argv.slice(2)).catch((e) => {
  process.exitCode = 1;
  const error = String(e.message).split("\n")[0];
  console.error(json ? JSON.stringify({ error }) : pc.red(error));
});
