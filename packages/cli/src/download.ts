import { setTimeout as wait } from "node:timers/promises";

class PermanentError extends Error {}

export function progress(message: string) {
  if (process.stderr.isTTY && !process.argv.includes("--json"))
    console.error(message);
}

// Only retry transport failures. Verification and activation run outside this loop.
export async function downloadFile(
  url: string,
  label: string,
  limit: number,
  pause: (ms: number) => Promise<void> = wait,
) {
  for (let attempt = 1; ; attempt++) {
    let delay = 500 * 2 ** (attempt - 1);
    try {
      progress(`Downloading ${label} (attempt ${attempt}/3)`);
      const response = await fetch(url, {
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        const status = response.status;
        const message = `${label} download failed: HTTP ${status}`;
        if (![408, 429, 500, 502, 503, 504].includes(status))
          throw new PermanentError(message);
        const retry = response.headers.get("retry-after");
        if (retry) {
          const ms = /^\d+$/.test(retry)
            ? Number(retry) * 1000
            : Date.parse(retry) - Date.now();
          if (ms > 30000)
            throw new PermanentError(message + ". Try again later.");
          if (ms > delay) delay = ms;
        }
        throw Error(message);
      }
      if (!response.body) throw Error("Empty response");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0,
        next = 5_000_000;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > limit) throw new PermanentError("Oversized " + label);
          chunks.push(part.value);
          if (size >= next) {
            progress(`${label}: ${Math.floor(size / 1e6)} MB received`);
            next = size + 5_000_000;
          }
        }
        return Buffer.concat(chunks, size);
      } finally {
        await reader.cancel().catch(() => {});
      }
    } catch (error) {
      if (
        error instanceof PermanentError ||
        (error instanceof Error && error.name === "AbortError")
      )
        throw error;
      if (attempt === 3)
        throw Error(
          `${label} download failed after 3 attempts. Check your connection and retry skillpick update. (${error instanceof Error ? error.message : "network error"})`,
        );
      await pause(delay);
    }
  }
}
