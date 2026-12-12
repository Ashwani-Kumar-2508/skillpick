import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { performance } from "node:perf_hooks";
const start = performance.now();
const child = spawn(
  process.execPath,
  ["--import", "./scripts/rss.mjs", "dist/server.js"],
  { stdio: ["pipe", "pipe", "inherit", "ipc"] },
);
try {
  child.stdin.write(
    JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        clientInfo: { name: "probe", version: "1" },
        capabilities: {},
      },
    }) + "\n",
  );
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    if (!JSON.parse(line).result) throw Error("Server did not initialize");
    const ms = performance.now() - start;
    const rss = await new Promise((resolve) => {
      child.once("message", resolve);
      child.send("measure");
    });
    console.log({ startup_ms: ms, rss_mb: rss });
    if (ms > 500 || rss > 80) process.exitCode = 1;
    break;
  }
} finally {
  child.kill();
}
