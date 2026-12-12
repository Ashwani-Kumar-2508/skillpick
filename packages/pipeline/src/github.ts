import { setTimeout as delay } from "node:timers/promises";
export async function api(
  path: string,
  wait: (n: number) => Promise<unknown> = delay,
  shaOnly = false,
) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://api.github.com/repos/" + path, {
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
      headers: {
        ...(process.env.GITHUB_TOKEN
          ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN }
          : {}),
        ...(shaOnly ? { Accept: "application/vnd.github.sha" } : {}),
      },
    });
    if (r.ok) return shaOnly ? (await r.text()).trim() : r.json();
    if (r.status === 401)
      throw Error("GitHub rejected GITHUB_TOKEN. Set a valid read-only token.");
    if (
      r.status === 403 &&
      r.headers.get("x-ratelimit-remaining") !== "0" &&
      !r.headers.has("retry-after") &&
      r.headers.has("x-ratelimit-remaining")
    )
      throw Error("Unavailable upstream 403");
    if (r.status !== 429 && r.status !== 403)
      throw Error("Unavailable upstream " + r.status);
    await wait(
      Math.min(
        60000,
        1000 * 2 ** i * Number(r.headers.get("retry-after") || 1),
      ),
    );
  }
  throw Error("GitHub rate limit. Retry later with GITHUB_TOKEN.");
}
