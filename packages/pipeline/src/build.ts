import {
  existsSync,
  readdirSync,
  readFileSync,
  appendFileSync,
  mkdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { join, basename, relative, dirname } from "node:path";
import { encode, decode } from "gpt-tokenizer";
import { parse } from "yaml";
import { atomic, read, guarded } from "../../core/src/store";
import {
  agents,
  skill,
  license,
  catalog,
  tool,
  type SkillRecord,
} from "../../core/src/schema";
import { sha, index, Router, cosine } from "../../core/src/router";
import type { Models } from "../../core/src/models";
import { inspect } from "./security";
import { explain } from "./sources";
import { modelFiles } from "./model-cache";
import { names } from "../../core/src/models";
import { batches, local } from "./evals";
export const quotas = {
  popular: 500,
  ecc: 140,
  vendor: 120,
  framework: 120,
  defense: 70,
  named: 63,
  data: 60,
  writing: 60,
  infra: 40,
  mobile: 27,
};
export interface Source {
  notice?: string;
  repo: string;
  category: string;
  commit: string;
  license: string;
  root: string;
  stars: number;
  last: string;
}
type Row = { s: SkillRecord; dir: string; body: string; score: number };
function select(rows: Row[], count: number) {
  const sorted = rows.sort(
    (a, b) => b.score - a.score || a.s.id.localeCompare(b.s.id),
  );
  const picked = new Set<Row>();
  for (const [cat, n] of Object.entries(quotas))
    for (const row of sorted
      .filter((r) => r.s.category === cat)
      .slice(0, Math.floor((n * count) / 1200)))
      picked.add(row);
  for (const r of sorted) if (picked.size < count) picked.add(r);
  return [...picked].slice(0, count);
}
export function minhash(body: string) {
  const words = body.toLowerCase().split(/\s+/).slice(0, 4096);
  const values = new Uint32Array(48).fill(0xffffffff);
  for (let i = 0; i < words.length; i++) {
    const hash = Number.parseInt(
      sha(words.slice(i, i + 4).join(" ")).slice(0, 8),
      16,
    );
    for (let j = 0; j < values.length; j++)
      values[j] = Math.min(
        values[j],
        Math.imul(hash ^ (hash >>> 16), 2654435761 + 2 * j) >>> 0,
      );
  }
  return values;
}
export function findDirs(root: string) {
  const result: string[] = [];
  function walk(dir: string) {
    if (existsSync(join(dir, "SKILL.md"))) result.push(dir);
    for (const item of readdirSync(dir, { withFileTypes: true }))
      if (
        !item.isSymbolicLink() &&
        item.isDirectory() &&
        ![".git", "node_modules"].includes(item.name)
      )
        walk(join(dir, item.name));
  }
  walk(root);
  return result.sort();
}
const groups = [
  /brainstorm|planning|writing-plans/,
  /test-driven|tdd/,
  /systematic-debug|debugging/,
  /code-review/,
  /frontend-design|design-taste/,
  /writing|humanizer/,
  /security-(review|audit)/,
  /verification-before-completion/,
];
export async function build(
  base: string,
  sources: Source[],
  opts: {
    count: number;
    fixture?: boolean;
    keywordOnly?: boolean;
    mode?: string;
    generate?: typeof local;
    model?: Models;
    refresh?: boolean;
    stopAfter?: number;
  },
) {
  if (!opts.fixture && !opts.model && !opts.keywordOnly)
    throw Error(
      "Production builds require verified models. Run pnpm pipeline models or explicitly use --keyword-only.",
    );
  const work = join(base, ".work"),
    out = join(base, "build.tmp"),
    check = join(work, "records.jsonl");
  mkdirSync(work, { recursive: true });
  const timers: Record<string, number> = {},
    excluded: Record<string, number> = {};
  function exclude(reason: string) {
    excluded[reason] = (excluded[reason] || 0) + 1;
  }
  let start = Date.now();
  function time(stage: string) {
    timers[stage] = Date.now() - start;
    start = Date.now();
  }
  const cache = new Map<string, SkillRecord>();
  if (!opts.refresh && existsSync(check))
    for (const line of read(check).split("\n"))
      if (line)
        try {
          const row = skill.parse(JSON.parse(line));
          cache.set(row.source.commit + row.source.path, row);
        } catch {
          continue;
        }
  const overrides = existsSync(join(base, "overrides.yaml"))
    ? parse(read(join(base, "overrides.yaml")))
    : {};
  const rows: Row[] = [],
    seen = new Set<string>();
  let examined = 0;
  const all = sources.flatMap((src) =>
    findDirs(src.root).map((dir) => ({ src, dir })),
  );
  for (const { src, dir } of all) {
    const path = relative(src.root, dir).replaceAll("\\", "/") || ".";
    const id = src.repo + "/" + basename(dir);
    try {
      if (overrides[id]?.exclude) throw Error("override");
      const lic = license.parse(src.license);
      if (!opts.fixture) {
        if (!src.notice) throw Error("license");
        for (
          let current = dir;
          current !== src.root;
          current = dirname(current)
        ) {
          for (const file of readdirSync(current).filter((x) =>
            /^licen[sc]e(?:$|\.)/i.test(x),
          )) {
            if (read(guarded(current, file)).trim() !== src.notice.trim())
              throw Error("nested-license");
          }
        }
      }
      const cached = cache.get(src.commit + path);
      let s: SkillRecord, body: string;
      if (
        cached &&
        cached.id === id &&
        cached.license === lic &&
        cached.files.every(
          (f) => sha(readFileSync(guarded(dir, f.path))) === f.sha256,
        )
      ) {
        s = cached;
        body = read(join(dir, "SKILL.md")).replace(
          /^---\r?\n[\s\S]*?\r?\n---\r?\n/,
          "",
        );
      } else {
        const result = inspect(dir, !opts.fixture);
        const { meta, files } = result;
        body = result.body;
        if (meta.license && meta.license !== lic) throw Error("license");
        const scripts = [...files.keys()].some((k) =>
          /\.(sh|py|js|ps1|ts)$/.test(k),
        );
        const quality = Math.min(1, body.length / 1800),
          clarity = Math.min(1, meta.description.length / 120);
        const refs = agents.filter((a) => body.toLowerCase().includes(a));
        const family =
          overrides[id]?.family ||
          groups.find((g) => g.test(meta.name))?.source.split("|")[0] ||
          meta.name;
        s = skill.parse({
          id,
          name: meta.name,
          description: meta.description,
          category: src.category,
          family,
          canonical: true,
          alternatives: [],
          source: {
            repo: src.repo,
            path,
            commit: src.commit,
            url:
              "https://github.com/" +
              src.repo +
              "/tree/" +
              src.commit +
              "/" +
              path,
          },
          license: lic,
          attribution: src.repo + " contributors",
          files: [...files].map(([path, b]) => ({
            path,
            sha256: sha(b),
            bytes: b.length,
          })),
          body_tokens: encode(body).length,
          requires: {
            bash: /\bbash\b|\.sh\b/i.test(body),
            network: /https?:/i.test(body),
            python: /\bpython/i.test(body),
            node: /\bnode\b/i.test(body),
            mcp: [],
            env_keys: [],
          },
          compat: Object.fromEntries(
            agents.map((a) => [
              a,
              refs.length && !refs.includes(a) ? "partial" : "ok",
            ]),
          ),
          agent_specific_refs: refs,
          has_scripts: scripts,
          risk: { level: "none", findings: [] },
          quality: {
            score: (quality + clarity) / 2,
            description: clarity,
            content: quality,
            structure: body.includes("#") ? 1 : 0.5,
            eval_pass_rate: 0,
          },
          popularity: { installs: 0, stars: src.stars, last_commit: src.last },
          triggers: [],
          anti_triggers: [],
          eval_source: "agent",
          pairs_with: overrides[id]?.pairs_with || [],
          next: overrides[id]?.next || [],
          conflicts_with: overrides[id]?.conflicts_with || [],
          supersedes: overrides[id]?.supersedes || [],
          lang: "en",
          chunk_ids: [],
          version: src.commit.slice(0, 12),
          last_verified: new Date().toISOString(),
        });
        appendFileSync(check, JSON.stringify(s) + "\n");
      }
      if (seen.has(id)) throw Error("duplicate-id");
      seen.add(id);
      const popularity =
        Math.min(1, Math.log1p(src.stars) / 12) * 0.8 +
        0.2 *
          Math.exp(
            -Math.max(0, Date.now() - Date.parse(src.last)) / 31536000000,
          );
      rows.push({
        s,
        body,
        dir,
        score:
          0.25 * popularity +
          0.2 * s.quality.score +
          0.15 * s.quality.description,
      });
    } catch (e: any) {
      if (
        !opts.fixture &&
        (e.name === "ZodError" ||
          e.name === "YAMLParseError" ||
          ["name", "frontmatter", "license", "nested-license"].includes(
            e.message,
          ))
      )
        console.error(
          "Excluded " +
            join(dir, "SKILL.md") +
            " [" +
            src.repo +
            "] " +
            ((
              {
                name: "skill name must match the directory and description must not be blank",
                frontmatter: "missing YAML frontmatter",
                license: "skill and repository licenses differ",
                "nested-license": "conflicting nested license",
              } as Record<string, string>
            )[e.message] || explain(e)),
        );
      exclude(
        e.name === "ZodError"
          ? "schema or license"
          : String(e.message).split("\n")[0].slice(0, 60),
      );
    }
    examined++;
    if (examined === opts.stopAfter) throw Error("Interrupted");
    if (examined % 25 === 0 && !opts.fixture)
      console.error(
        examined +
          "/" +
          all.length +
          " ETA " +
          Math.ceil(
            ((Date.now() - start) * (all.length - examined)) / examined / 1000,
          ) +
          "s",
      );
  }
  time("validation and security");
  const unique: Row[] = [],
    signatures: Uint32Array[] = [],
    vecs: Float32Array[] = [];
  for (const r of rows.sort((a, b) => b.score - a.score)) {
    const sig = minhash(r.body),
      v = await opts.model?.embed(r.s.name + " " + r.s.description);
    const duplicate = signatures.findIndex(
      (other, i) =>
        sig.filter((n, k) => n === other[k]).length / sig.length >= 0.92 ||
        (v && cosine(v, vecs[i]) >= 0.92),
    );
    if (duplicate >= 0) {
      exclude("duplicate");
      continue;
    }
    if (v) vecs.push(v);
    signatures.push(sig);
    unique.push(r);
  }
  time("dedupe");
  // Preserve batch boundaries across operator pauses even if upstream stars change.
  const previousPath = join(work, "evals", "inputs.json");
  const previous: { id: string }[] =
    !opts.refresh && existsSync(previousPath)
      ? JSON.parse(read(previousPath))
      : [];
  const eligible = new Map(unique.map((r) => [r.s.id, r]));
  const shortlist = previous.length
    ? previous.map(({ id }) => {
        const row = eligible.get(id);
        if (!row)
          throw Error(
            "Exported skill is no longer eligible. Review sources and restart with --from shortlist.",
          );
        eligible.delete(id);
        return row;
      })
    : select(unique, Math.ceil(opts.count * 1.25));
  if (shortlist.length < opts.count)
    throw Error(
      "Insufficient eligible skills: " +
        shortlist.length +
        " of " +
        opts.count +
        " " +
        JSON.stringify(excluded),
    );
  const evals = await batches(
    join(work, "evals"),
    shortlist.map(({ s, body }) => ({ ...s, body })),
    opts.mode,
    opts.generate,
  );
  if (evals.size !== shortlist.length)
    return { pending: shortlist.length - evals.size, excluded };
  time("evals");
  const testVectors = new Float32Array(opts.model ? shortlist.length * 384 : 0);
  if (opts.model)
    for (const [i, r] of shortlist.entries()) {
      testVectors.set(vecs[unique.indexOf(r)], i * 384);
      r.s.chunk_ids = [String(i)];
    }
  const router = new Router(
    shortlist.map((x) => x.s),
    undefined,
    opts.model,
    testVectors,
    (s) => decode(encode(shortlist.find((r) => r.s === s)!.body).slice(0, 400)),
  );
  for (const r of shortlist) {
    const { s } = r,
      row = evals.get(s.id)!;
    let right = 0;
    for (const p of row.should_trigger)
      right += +(await router.find(p)).results.some((x) => x.id === s.id);
    for (const p of row.should_not_trigger)
      right += +!(await router.find(p)).results.some((x) => x.id === s.id);
    s.quality.eval_pass_rate = right / 20;
    s.eval_source = row.source;
    r.score =
      (0.35 * right) / 20 +
      0.6 * r.score +
      0.03 * s.quality.score +
      0.01 * s.quality.description;
  }
  time("self-test");
  const selected = select(shortlist, opts.count),
    skills = selected.map((r) => r.s);
  const core = groups
    .map((g) => skills.find((s) => g.test(s.name) || g.test(s.family))?.id)
    .filter((x): x is string => !!x);
  if (!opts.fixture && new Set(core).size !== 8)
    throw Error(
      "Missing canonical core skills. Add pinned sources or family overrides.",
    );
  const toolPath = join(base, "tools.yaml");
  let rawTools: unknown;
  try {
    rawTools = parse(read(toolPath));
  } catch (e) {
    throw Error(toolPath + " [tool list] " + explain(e));
  }
  if (!Array.isArray(rawTools))
    throw Error(toolPath + " [tool list] expected a YAML list");
  const tools = rawTools.map((row, i) => {
    const result = tool.safeParse(row);
    if (!result.success)
      throw Error(
        toolPath +
          " [" +
          (row?.homepage || row?.name || "unknown tool") +
          ", entry " +
          i +
          "] " +
          explain(result.error),
      );
    return result.data;
  });
  if (!opts.fixture && tools.length !== 80)
    throw Error("Expected 80 verified tools, found " + tools.length);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const manifest: SkillRecord["files"] = [];
  function write(path: string, data: Buffer | string) {
    const bytes = Buffer.from(data);
    atomic(join(out, path), bytes);
    manifest.push({ path, bytes: bytes.length, sha256: sha(bytes) });
  }
  const chunks: { id: string; text: string }[] = [],
    vectors: Buffer[] = [];
  for (const { s, body, dir } of selected) {
    s.chunk_ids = [];
    const siblings = skills.filter((x) => x.family === s.family);
    s.canonical = siblings[0] === s;
    s.alternatives = siblings.filter((x) => x !== s).map((x) => x.id);
    const tokens = encode(body),
      texts = [s.name + " " + s.description];
    for (let i = 0; i < tokens.length; i += 448)
      texts.push(decode(tokens.slice(i, i + 512)));
    for (const text of texts) {
      s.chunk_ids.push(String(chunks.length));
      chunks.push({ id: s.id, text });
      if (opts.model) {
        const vec = await opts.model.embed(text);
        if (vec.length !== 384) throw Error("Invalid vector");
        vectors.push(Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength));
      }
    }
    for (const f of s.files) {
      const bytes = readFileSync(guarded(dir, f.path));
      if (sha(bytes) !== f.sha256)
        throw Error(
          f.path + " [" + s.source.repo + "] source changed after scanning",
        );
      write("skills/" + s.id + "/" + f.path, bytes);
    }
  }
  if (opts.model && !opts.fixture) {
    for (const name of names)
      for (const leaf of modelFiles) {
        const path = "models/" + name + "/" + leaf;
        write(path, readFileSync(guarded(base, path)));
      }
  }
  time("embed and mirror");
  write(
    "catalog.json",
    JSON.stringify(catalog.parse({ schema: 1, skills, tools, core })),
  );
  write("chunks.json", JSON.stringify(chunks));
  write("vectors.f32", Buffer.concat(vectors));
  write("bm25.json", JSON.stringify(index(skills)));
  write(
    "NOTICE",
    skills
      .map((s) => [s.id, s.license, s.attribution, s.source.url].join(" "))
      .join("\n") +
      "\n\n" +
      sources
        .filter((src) => skills.some((s) => s.source.repo === src.repo))
        .map((src) => src.repo + "\n" + (src.notice || ""))
        .join("\n\n"),
  );
  time("index");
  const counts = (keys: string[]) =>
    Object.fromEntries(
      [...new Set(keys)].map((k) => [k, keys.filter((x) => x === k).length]),
    );
  const report = {
    engine: opts.model ? "hybrid" : "keyword-only",
    skills: skills.length,
    tools: tools.length,
    excluded,
    families: new Set(skills.map((s) => s.family)).size,
    categories: counts(skills.map((s) => s.category)),
    evals: counts(skills.map((s) => s.eval_source)),
    lowest: selected
      .sort((a, b) => a.score - b.score)
      .slice(0, 10)
      .map((x) => [x.s.id, x.score]),
    milliseconds: timers,
  };
  write(
    "REPORT.md",
    "# Catalog report\n\n    " +
      JSON.stringify(report, null, 2).replaceAll("\n", "\n    "),
  );
  atomic(
    join(out, "manifest.json"),
    JSON.stringify({ schema: 1, version: "1.0.0", files: manifest }),
  );
  rmSync(join(base, "build"), { recursive: true, force: true });
  renameSync(out, join(base, "build"));
  return report;
}
