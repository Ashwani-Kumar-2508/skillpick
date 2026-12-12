import { cloneCache, existingParent } from "./clone-cache";
import { spawnSync } from "node:child_process";
import { statfsSync } from "node:fs";
import { loadSources } from "./sources";
import { prepareModels } from "./model-cache";
export const scanners = ["semgrep", "gitleaks"] as const;
const probeTool = (cmd: string, args: string[]) =>
  spawnSync(cmd, args, {
    timeout: 30000,
    windowsHide: true,
    stdio: "ignore",
    env: { ...process.env, GITHUB_TOKEN: "", SEMGREP_SEND_METRICS: "off" },
  }).status === 0;
type Log = (line: string) => void;
function check(name: string, run: () => string, log: Log) {
  try {
    log("[OK] " + name + " " + run());
  } catch (e) {
    throw Error("[FAIL] " + name + " " + (e as Error).message);
  }
}
export function preflight(probe = probeTool, log: Log = () => {}) {
  for (const cmd of scanners)
    check(
      cmd,
      () => {
        if (
          !probe(
            cmd,
            cmd === "semgrep"
              ? ["--disable-version-check", "--version"]
              : ["version"],
          )
        )
          throw Error(
            (cmd === "semgrep"
              ? "Semgrep CE missing or broken. Install with pipx install semgrep."
              : "Gitleaks missing or broken. Install the platform binary from https://github.com/gitleaks/gitleaks/releases.") +
              " Add to PATH and retry pnpm pipeline preflight.",
          );
        return "ready";
      },
      log,
    );
}
function free(base: string) {
  const { bavail, bsize } = statfsSync(base);
  return bavail * bsize;
}
export function disk(
  base: string,
  log: Log,
  available = free,
  minimumMiB = 1024,
) {
  check(
    "Disk space",
    () => {
      const mib = Math.floor(available(base) / 1048576);
      if (mib < minimumMiB)
        throw Error(
          "Only " +
            mib +
            " MiB free at " +
            base +
            ". Free at least " +
            minimumMiB +
            " MiB before continuing.",
        );
      return mib + " MiB free at " + base;
    },
    log,
  );
}
export async function productionPreflight(
  base: string,
  keywordOnly: boolean,
  {
    probe = probeTool,
    available = free,
    prepare = prepareModels,
    sources = loadSources,
    log = (s: string) => console.error(s),
  } = {},
) {
  check(
    "GITHUB_TOKEN",
    () => {
      if (!process.env.GITHUB_TOKEN?.trim())
        throw Error(
          "Set GITHUB_TOKEN to a read-only GitHub token in this shell.",
        );
      return "set";
    },
    log,
  );
  preflight(probe, log);
  disk(base, log, available);
  const cache = cloneCache();
  log("[OK] External clone cache " + cache);
  disk(existingParent(cache), log, available);
  let model;
  if (keywordOnly) log("[SKIP] Models disabled by explicit --keyword-only");
  else {
    try {
      model = await prepare(base);
      if (!model)
        throw Error("No usable retrieval models. Retry pnpm pipeline models.");
      log("[OK] Both retrieval models verified");
    } catch (e) {
      throw Error("[FAIL] Models " + (e as Error).message);
    }
  }
  try {
    const pins = await sources(base);
    log("[OK] sources.yaml " + pins.length + " eligible repositories");
    return { pins, model, cache };
  } catch (e) {
    await model?.close();
    throw Error("[FAIL] Sources " + (e as Error).message);
  }
}
