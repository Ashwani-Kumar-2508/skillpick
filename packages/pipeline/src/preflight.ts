import { spawnSync } from "node:child_process";
export const scanners = ["semgrep", "gitleaks"] as const;
export function preflight(
  probe = (cmd: string, args: string[]) =>
    spawnSync(cmd, args, {
      timeout: 30000,
      windowsHide: true,
      stdio: "ignore",
      env: { ...process.env, SEMGREP_SEND_METRICS: "off" },
    }).status === 0,
) {
  const missing = scanners.filter(
    (cmd) =>
      !probe(
        cmd,
        cmd === "semgrep"
          ? ["--disable-version-check", "--version"]
          : ["version"],
      ),
  );
  if (missing.length)
    throw Error(
      missing
        .map((cmd) =>
          cmd === "semgrep"
            ? "Semgrep CE missing or broken. Install with pipx install semgrep."
            : "Gitleaks missing or broken. Install the platform binary from https://github.com/gitleaks/gitleaks/releases.",
        )
        .join(" ") + " Add to PATH and rerun pnpm pipeline preflight.",
    );
}
