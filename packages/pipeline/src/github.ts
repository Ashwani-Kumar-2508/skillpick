import { setTimeout as delay } from "node:timers/promises";
export async function api(
  path: string,
  wait: (n: number) => Promise<unknown> = delay,
) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://api.github.com/repos/" + path, {
      redirect: "manual",
      headers: process.env.GITHUB_TOKEN
        ? { Authorization: "Bearer " + process.env.GITHUB_TOKEN }
        : {},
    });
    if (r.ok) return r.json();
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
