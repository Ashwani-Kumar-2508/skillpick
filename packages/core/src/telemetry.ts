import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { lockSync } from "proper-lockfile";
import { event, type Event } from "./event";
import { home, atomic, read } from "./store";
export const day = 86400000;
export function telemetry(action: string, dir = home) {
  const flag = join(dir, "telemetry"),
    path = join(dir, "pending.jsonl");
  if (action === "on" || action === "off") {
    atomic(flag, action);
    if (action === "off")
      for (const name of ["pending.jsonl", "install-id", "last-sent"])
        rmSync(join(dir, name), { force: true });
  } else if (action === "show")
    return existsSync(path)
      ? read(path)
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((s) => event.parse(JSON.parse(s)))
      : [];
  else if (action !== "status") throw Error("Invalid telemetry action");
  return existsSync(flag) ? read(flag) : "off";
}
export async function record(
  data: Pick<Event, "skill_id" | "action"> &
    Partial<Pick<Event, "agent" | "outcome" | "engine" | "latency_ms">>,
  dir = home,
  now = Date.now(),
  endpoint = process.env.SKILLPICK_TELEMETRY_URL,
) {
  try {
    if (telemetry("status", dir) !== "on") return;
    const unlock = lockSync(dir, { lockfilePath: join(dir, "telemetry.lock") });
    try {
      if (telemetry("status", dir) !== "on") return;
      const id = join(dir, "install-id"),
        last = join(dir, "last-sent"),
        path = join(dir, "pending.jsonl");
      if (!existsSync(id)) atomic(id, randomUUID());
      if (!existsSync(last)) atomic(last, String(now));
      const item = event.parse({
        install_id: read(id),
        os: process.platform,
        agent: "unknown",
        engine: "unknown",
        version: "1.0.0",
        outcome: "unknown",
        latency_ms: 0,
        ...data,
      });
      const rows = [...(telemetry("show", dir) as Event[]), item].slice(-100);
      atomic(path, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");
      if (
        !endpoint ||
        new URL(endpoint).protocol !== "https:" ||
        now - Number(read(last)) < day
      )
        return;
      atomic(last, String(now));
      const r = await fetch(endpoint, {
        method: "POST",
        redirect: "error",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rows),
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) rmSync(path, { force: true });
    } finally {
      unlock();
    }
  } catch {
    return;
  }
}
