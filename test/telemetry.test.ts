import { it, expect, vi } from "vitest";
import { fake } from "./fixtures/home";
import { record, telemetry, day } from "../packages/core/src/telemetry";
import worker from "../packages/telemetry-worker/src";
it("consent, clock skew, strict event data, rate limit and deletion", async () => {
  const f = fake(),
    fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));
  const send = (now: number) =>
    record(
      { action: "feedback", skill_id: "a/b/c" },
      f.home,
      now,
      "https://example.invalid",
    );
  try {
    await send(0);
    expect(telemetry("show", f.home)).toEqual([]);
    telemetry("on", f.home);
    await send(1);
    await send(0);
    expect(fetch).not.toHaveBeenCalled();
    const rows = telemetry("show", f.home);
    if (typeof rows === "string") throw Error("invalid queue");
    expect(rows).toHaveLength(2);
    await send(day + 1);
    await send(day + 2);
    expect(fetch).toHaveBeenCalledOnce();
    telemetry("off", f.home);
    expect(telemetry("show", f.home)).toEqual([]);
    const first = vi
      .fn()
      .mockResolvedValueOnce({ day: 1 })
      .mockResolvedValue(null);
    const env = { DB: { prepare: () => ({ bind: () => ({ first }) }) } };
    const post = async (body: unknown) =>
      (
        await worker.fetch(
          new Request("https://example.invalid", {
            method: "POST",
            body: JSON.stringify(body),
          }),
          env,
        )
      ).status;
    expect(await post([{ ...rows[0], task: "omitted" }])).toBe(400);
    expect(await post(rows)).toBe(204);
    expect(await post(rows)).toBe(429);
  } finally {
    fetch.mockRestore();
    f.cleanup();
  }
});
