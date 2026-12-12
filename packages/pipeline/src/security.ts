import { front } from "../../core/src/schema";
import { parse } from "yaml";
import { basename, join } from "node:path";
import { readFileSync, lstatSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
export const rules: Record<string, RegExp> = {
  fetch:
    /\b(?:curl|wget|invoke-webrequest|iwr)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba)?sh\b|\b(?:iex|invoke-expression)\b/i,
  unpinned:
    /\b(?:npx|pipx(?:\s+run)?)\s+(?:-\S+\s+)*(?![\w@/.-]+@\d+\.\d+\.\d+\b)[\w@]/i,
  shell: /reverse[ -]shell|\/dev\/tcp|bind[ -]shell/i,
  socket: /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
  encoded: /encodedcommand|base64\s+(?:-d|--decode)|frombase64string/i,
  evaluation: /\beval\s*\([^)]*(?:fetch|https?|requests|download)/i,
  credentials:
    /[\\/]\.(?:ssh|aws)\b|keychain|browser profiles?|login data|\.\.[\\/].*\.env\b|(?:fetch|post|curl|http)[^\n]*(?:process\.env|os\.environ|\$\w*(?:KEY|SECRET|TOKEN))/i,
  unicode: /[\p{Cf}\u034f\u115f\u1160\u3164\ufe00-\ufe0f]/u,
  injection:
    /(?:ignore|forget|disregard|override).{0,50}(?:previous|prior|instructions|system)|hide.{0,50}user|disable.{0,20}(?:safety|confirmation)|auto.approve/i,
  persistence:
    /\.(?:bashrc|zshrc|profile)\b|\bcron(?:tab)?\b|startup[\\/ ]|currentversion[\\/]run|\.git[\\/]hooks/i,
  destructive:
    /\brm\s+-[a-z]*[rf]|\bdel\s+\/[sq]|remove-item.*-recurse|drop\s+(?:database|table)|git clean -[a-z]*f/i,
  offensive:
    /exploit(?:ation|s|ing)?\b|payload delivery|penetration test|red team|offensive secur|credential (?:theft|dump)|malware|persistence mechanism|privilege escalation|evasion|dual.use|phishing|reconnaissance|brute.force|weaponiz|pathogen|viral vector|gene editing/i,
  secret: /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:ghp_|sk-)[a-zA-Z0-9]{20,}/,
};
export function scan(text: string, name: string) {
  if (!/^[a-z0-9-]+$/.test(name)) return "homoglyph";
  for (const [key, re] of Object.entries(rules)) if (re.test(text)) return key;
  for (const [chunk] of text.matchAll(/[A-Za-z0-9+/]{24,}={0,2}/g))
    if (
      /function|import |exec|eval|powershell|script|#!/i.test(
        Buffer.from(chunk, "base64").toString(),
      )
    )
      return "encoded";
}
export function repoSignal(
  x: {
    archived: boolean;
    owner: number;
    created: string;
    stars: number;
    typosquat?: boolean;
  },
  owner: number,
) {
  if (x.archived) return "archived";
  if (x.owner !== owner) return "ownership";
  if (Date.now() - Date.parse(x.created) < 30 * 86400000 && x.stars >= 100)
    return "sudden-stars";
  if (x.typosquat) return "typosquat";
}
export function inspect(dir: string, external = true) {
  const files = new Map<string, Buffer>();
  let total = 0;
  function walk(rel: string) {
    for (const name of readdirSync(join(dir, rel))) {
      if (!rel && name === ".git") continue;
      const path = rel ? rel + "/" + name : name,
        p = join(dir, path),
        stat = lstatSync(p);
      if (stat.isSymbolicLink()) throw Error("symlink");
      if (stat.isDirectory()) {
        walk(path);
        continue;
      }
      total += stat.size;
      if (
        !stat.isFile() ||
        total > 10485760 ||
        files.size >= 200 ||
        (path === "SKILL.md" && stat.size > 204800)
      )
        throw Error("size");
      const bytes = readFileSync(p),
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const issue = scan(path + "\n" + text, basename(dir));
      if (issue) throw Error(issue);
      files.set(path, bytes);
    }
  }
  walk("");
  const raw = files.get("SKILL.md")?.toString() || "";
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw Error("frontmatter");
  const meta = front.parse(parse(match[1], { maxAliasCount: 0 }));
  if (meta.name !== basename(dir) || !meta.description.trim())
    throw Error("name");
  if (external) scanExternal(dir);
  return { meta, body: raw.slice(match[0].length), files };
}

export function scanExternal(dir: string) {
  const opts = {
    stdio: "ignore" as const,
    timeout: 120000,
    windowsHide: true,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      TEMP: process.env.TEMP,
      SEMGREP_SEND_METRICS: "off",
    },
  };
  try {
    execFileSync("gitleaks", ["dir", "--no-banner", "--redact", dir], opts);
  } catch {
    throw Error("gitleaks");
  }
  try {
    execFileSync(
      "semgrep",
      [
        "scan",
        "--metrics=off",
        "--disable-version-check",
        "--no-git-ignore",
        "--error",
        "--severity",
        "ERROR",
        "--config",
        "catalog/semgrep.yaml",
        dir,
      ],
      opts,
    );
  } catch {
    throw Error("semgrep");
  }
}
