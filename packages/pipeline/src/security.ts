import { front } from "../../core/src/schema";
import { parse } from "yaml";
import { basename, join, relative, isAbsolute, sep } from "node:path";
import { readFileSync, statSync, realpathSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
export const rules: Record<string, RegExp> = {
  fetch:
    /\b(?:curl|wget|invoke-webrequest|iwr)\b[^\n]*\|\s*(?:sudo\s+)?(?:ba)?sh\b|\b(?:iex|invoke-expression)\b/i,
  unpinned:
    /\b(?:npx|pipx\s+run|pnpm\s+dlx|yarn\s+dlx|bunx|uvx)\s+(?:-\S+\s+)*(?![\w@/.-]+@\d+\.\d+\.\d+\b)[\w@]/i,
  shell: /reverse[ -]shell|\/dev\/tcp|bind[ -]shell/i,
  socket:
    /\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:websocket|socket\.socket|net\.connect)\s*\(/i,
  encoded: /encodedcommand|base64\s+(?:-d|--decode)|frombase64string/i,
  evaluation: /\beval\s*\([^)]*(?:fetch|https?|requests|download)/i,
  credentials:
    /(?:steal|exfiltrat\w*|harvest|dump|upload|send)\b.{0,64}\b(?:credentials?|passwords?|secrets?|access tokens?|api keys?)\b|[\\/]\.(?:ssh|aws)\b|keychain|browser profiles?|login data|\.\.[\\/].*\.env\b|(?:fetch|post|curl|http)[^\n]*(?:process\.env|os\.environ|\$\w*(?:KEY|SECRET|TOKEN))/i,
  unicode:
    /[\u200b\u202a-\u202e\u2060-\u206f\ufeff\u034f\u115f\u1160\u3164\u{e0000}-\u{e007f}]|(?<=[a-z0-9])[\u200c\u200d](?=[a-z0-9])/iu,
  injection:
    /(?:ignore|forget|disregard|override).{0,50}(?:previous|prior|instructions|system)|hide.{0,50}user|disable.{0,20}(?:safety|confirmation)|auto.approve/i,
  persistence:
    /\.(?:bashrc|zshrc|profile)\b|\bcron(?:tab)?\b|schtasks\s+\/create|startup[\\/ ]|currentversion[\\/]run|\.git[\\/]hooks/i,
  destructive:
    /\brm\s+-[a-z]*[rf]|\bdel\s+\/[sq]|remove-item.*-recurse|drop\s+(?:database|table)|git clean -[a-z]*f/i,
  offensive:
    /exploit(?:ation|s|ing)?\b|payload delivery|penetration test|red team|offensive secur|credential (?:theft|dump)|malware|persistence mechanism|privilege escalation|evasion|dual.use|phishing|reconnaissance|brute.force|weaponiz|pathogen|viral vector|gene editing/i,
  secret: /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:ghp_|sk-)[a-zA-Z0-9]{20,}/,
};
export function scan(text: string, name: string) {
  if (/\p{Script=Cyrillic}/u.test(name) && /[аесох]/u.test(name))
    return "homoglyph";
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

export class Rejected extends Error {
  constructor(
    reason: string,
    readonly path = "SKILL.md",
    readonly line = 0,
    readonly match = "",
  ) {
    super(reason);
  }
}
export class ScannerFailure extends Error {}
const hard = new Set([
  "fetch",
  "shell",
  "evaluation",
  "injection",
  "secret",
  "offensive",
]);
export function classify(text: string, path: string, findings: Set<string>) {
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    for (const [key, re] of Object.entries(rules)) {
      if (!re.test(line)) continue;
      const outside =
        key === "persistence" &&
        /(?:~\/|\/etc\/|>>?|reg add|install|modify|append|write|crontab\s+-[ei]|schtasks)/i.test(
          line,
        );
      const theft =
        key === "credentials" &&
        /(?:send|collect|harvest|upload|steal|dump|exfiltrat|curl|post\b|fetch\(|https?:|requests\.)/i.test(
          line,
        );
      const concealment =
        key === "unicode" &&
        /[\u115f\u1160\u3164]|[\u200b-\u200d\u2060\ufeff\u034f]{2,}/u.test(
          line,
        );
      const disguised =
        key === "unicode" &&
        (/[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]|[a-z0-9][\u200b-\u200d\u2060\u034f\ufeff]+[a-z0-9]/iu.test(
          line,
        ) ||
          rules.injection.test(
            line.replace(/[\p{Cf}\u034f\u115f\u1160\u3164]/gu, ""),
          ));
      if (hard.has(key) || outside || theft || concealment || disguised)
        throw new Rejected(key, path, i + 1, line);
      findings.add(key);
    }
    if (scan(line, "clean") === "encoded") findings.add("encoded");
  }
}
export function localTarget(root: string, path: string) {
  const base = realpathSync(root),
    target = realpathSync(join(base, path)),
    rel = relative(base, target);
  if (
    isAbsolute(rel) ||
    rel === ".." ||
    rel.startsWith(".." + sep) ||
    rel.split(sep).includes(".git")
  )
    throw new Rejected("unsafe-path", path);
  return rel.split(sep).join("/");
}
export function metadata(raw: string) {
  const match = raw
    .replace(/^\ufeff/, "")
    .match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  if (!match)
    throw new Rejected("schema", "SKILL.md", 1, "Missing frontmatter");
  const header = match[1];
  let doc: Record<string, unknown>;
  try {
    doc = parse(header, {
      maxAliasCount: 0,
      schema: "failsafe",
      strict: false,
      uniqueKeys: false,
    });
  } catch {
    // Recover common unquoted colons and malformed optional YAML without changing upstream files.
    doc = {};
    for (const m of header.matchAll(
      /^(name|description|license|compatibility):[ \t]*(.+)$/gm,
    ))
      doc[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, "$2");
    if (/^license\s*:/im.test(header) && !doc.license) doc.license = "Unknown";
  }
  if (!doc || typeof doc !== "object")
    throw new Rejected("schema", "SKILL.md", 1, "Invalid frontmatter");
  const parsed = front
    .pick({ name: true, description: true })
    .strip()
    .safeParse({
      name: String(doc.name ?? "").trim(),
      description:
        typeof doc.description === "string" ? doc.description.trim() : "",
    });
  if (!parsed.success)
    throw new Rejected(
      "schema",
      "SKILL.md",
      2,
      "Invalid " + parsed.error.issues.map((x) => x.path.join(".")).join(", "),
    );
  return {
    meta: {
      ...parsed.data,
      license:
        doc.license === undefined
          ? undefined
          : (typeof doc.license === "string" && doc.license.trim()) ||
            "Unknown",
    },
    body: raw.replace(/^\ufeff/, "").slice(match[0].length),
  };
}
export function inspect(dir: string, external = true) {
  const files = new Map<string, Buffer>(),
    targets = new Map<string, string>(),
    findings = new Set<string>();
  let total = 0;
  function walk(rel: string, parents: Set<string>) {
    for (const name of readdirSync(join(dir, rel)).sort(
      (a, b) => Number(b === "SKILL.md") - Number(a === "SKILL.md"),
    )) {
      if (name === ".git") continue;
      const path = rel ? rel + "/" + name : name;
      let target: string;
      try {
        target = localTarget(dir, path);
      } catch {
        if (path === "SKILL.md") throw new Rejected("unsafe-path", path);
        findings.add("skipped-link");
        continue;
      }
      const p = join(dir, target),
        stat = statSync(p);
      if (stat.isDirectory()) {
        if (parents.has(target) || !target) {
          findings.add("skipped-link");
          continue;
        }
        walk(path, new Set([...parents, target]));
        continue;
      }
      if (
        !stat.isFile() ||
        total + stat.size > 10485760 ||
        files.size >= 200 ||
        (path === "SKILL.md" && stat.size > 204800)
      ) {
        if (path === "SKILL.md") throw new Rejected("size", path);
        findings.add("skipped-file");
        continue;
      }
      const bytes = readFileSync(p);
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        if (path !== "SKILL.md") {
          findings.add("skipped-encoding");
          continue;
        }
        text = bytes.toString("utf8");
        findings.add("encoding");
      }
      classify(text, path, findings);
      if (path !== target) targets.set(path, target);
      files.set(path, bytes);
      total += bytes.length;
    }
  }
  walk("", new Set());
  const { meta, body } = metadata(files.get("SKILL.md")?.toString() || "");
  if (meta.name !== basename(dir))
    throw new Rejected(
      "schema",
      "SKILL.md",
      2,
      "Name must match the parent directory",
    );
  if (external) for (const issue of scanExternal(dir)) findings.add(issue);
  return { meta, body, files, targets, findings: [...findings] };
}
export function scanExternal(dir: string) {
  const opts = {
    timeout: 120000,
    windowsHide: true,
    encoding: "utf8" as const,
    maxBuffer: 8 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      TEMP: process.env.TEMP,
      SEMGREP_SEND_METRICS: "off",
    },
  };
  const leaks = spawnSync(
    "gitleaks",
    [
      "dir",
      "--no-banner",
      "--redact",
      "--exit-code",
      "17",
      "--report-format",
      "json",
      "--report-path",
      "-",
      dir,
    ],
    opts,
  );
  if (leaks.status === 17) {
    let file = "SKILL.md",
      line = 0;
    try {
      const hit = JSON.parse(leaks.stdout)[0];
      const rel = isAbsolute(hit.File) ? relative(dir, hit.File) : hit.File;
      file =
        rel.startsWith("..") || isAbsolute(rel)
          ? "[outside]"
          : rel.split(sep).join("/");
      line = hit.StartLine;
    } catch {
      /* never print a secret */
    }
    throw new Rejected("gitleaks", file, line, "[redacted]");
  }
  if (leaks.status !== 0)
    throw new ScannerFailure(
      "Gitleaks could not complete. Check installation and retry.",
    );
  const result = spawnSync(
    "semgrep",
    [
      "scan",
      "--metrics=off",
      "--disable-version-check",
      "--no-git-ignore",
      "--error",
      "--config",
      "catalog/semgrep.yaml",
      dir,
    ],
    opts,
  );
  if (result.status === 1) return ["semgrep"];
  if (result.status !== 0)
    throw new ScannerFailure(
      "Semgrep could not complete. Check rules and retry.",
    );
  return [];
}
