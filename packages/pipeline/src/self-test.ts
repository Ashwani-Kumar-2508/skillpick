import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { encode, decode } from "gpt-tokenizer";
import { atomic, read } from "../../core/src/store";
import { Router, sha } from "../../core/src/router";
import type { SkillRecord } from "../../core/src/schema";
import type { Models } from "../../core/src/models";
import { assets } from "./model-cache";
import type { Result } from "./validation";

type Row = { s: SkillRecord; body: string };
type Log = (message: string) => void;
const modelKey = sha(JSON.stringify(assets.map((a) => a.hash)));
const routingKey = sha(
  ["router", "models", "tiers", "evidence", "capabilities", "adaptive"]
    .map((name) =>
      readFileSync(
        new URL("../../core/src/" + name + ".ts", import.meta.url),
        "utf8",
      ).replaceAll("\r\n", "\n"),
    )
    .join("\n"),
);

export function progress(
  work: string,
  stage: string,
  total: number,
  log: Log = console.error,
) {
  const start = Date.now();
  let last = 0,
    initial = 0;
  return (completed: number, force = false) => {
    const now = Date.now();
    if (!last) initial = completed;
    if (!force && completed !== total && now - last < 15000) return;
    last = now;
    const percent = total ? +((completed * 100) / total).toFixed(2) : 100;
    const etaSeconds =
      completed === total
        ? 0
        : completed === initial
          ? null
          : Math.ceil(
              ((now - start) * (total - completed)) /
                (completed - initial) /
                1000,
            );
    const state = {
      stage,
      completed,
      total,
      percent,
      etaSeconds,
      updated: new Date(now).toISOString(),
    };
    atomic(join(work, "progress.json"), JSON.stringify(state));
    log(
      stage +
        " " +
        completed +
        "/" +
        total +
        " (" +
        percent +
        "%)" +
        (etaSeconds === null ? "" : " ETA " + etaSeconds + "s"),
    );
  };
}

// Store a checksum alongside each vector block so even a same-size damaged
// checkpoint cannot contaminate the next catalog.
export async function embedTexts(
  work: string,
  texts: string[],
  embed: Models["embed"],
) {
  const key = sha(JSON.stringify([modelKey, routingKey, texts]));
  const file = join(work, "embeddings", key + ".bin");
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    const data = bytes.subarray(64);
    if (
      data.length === texts.length * 1536 &&
      sha(data) === bytes.toString("ascii", 0, 64)
    )
      return new Float32Array(Uint8Array.from(data).buffer);
  }
  const vectors = new Float32Array(texts.length * 384);
  for (const [i, text] of texts.entries()) {
    const v = await embed(text);
    if (v.length !== 384 || !v.every(Number.isFinite))
      throw Error("Invalid embedding");
    vectors.set(v, i * 384);
  }
  const bytes = Buffer.from(vectors.buffer);
  atomic(file, Buffer.concat([Buffer.from(sha(bytes)), bytes]));
  return vectors;
}

export function scoringContext(rows: Row[], hybrid: boolean) {
  // All candidates can affect every match. Exclude volatile timestamps, star
  // counts and computed scores, which do not affect routing.
  return sha(
    JSON.stringify([
      1,
      routingKey,
      hybrid ? modelKey : "keyword",
      rows.map(({ s, body }) => [
        s.id,
        s.name,
        s.description,
        s.family,
        s.tier,
        s.triggers,
        s.anti_triggers,
        s.routing,
        s.quality.score,
        s.conflicts_with,
        s.supersedes,
        s.pairs_with,
        s.next,
        sha(body),
      ]),
    ]),
  );
}
export function scoreFile(work: string, context: string, row: Result) {
  const key = sha(
    JSON.stringify([row.id, row.should_trigger, row.should_not_trigger]),
  );
  return join(work, "self-test", context, key + ".json");
}
function checksumFor(path: string, right: number) {
  return sha(path.split(/[\\/]/).slice(-2).join("/") + "=" + right);
}
export function saveScore(path: string, right: number) {
  atomic(
    path,
    JSON.stringify({
      right,
      checksum: checksumFor(path, right),
    }),
  );
}
function loadScore(path: string) {
  if (!existsSync(path)) return;
  try {
    const { right, checksum } = JSON.parse(read(path));
    if (
      Number.isInteger(right) &&
      right >= 0 &&
      right <= 20 &&
      checksum === checksumFor(path, right)
    )
      return right as number;
  } catch (e) {
    if (!(e instanceof SyntaxError || e instanceof TypeError)) throw e;
  }
}

export async function scorePrompts(
  work: string,
  context: string,
  prompts: Result[],
  find: (p: string) => Promise<string[]>,
  log: Log = console.error,
) {
  const files = prompts.map((row) => scoreFile(work, context, row));
  const scores = files.map((file) => loadScore(file) ?? -1);
  let completed = scores.filter((n) => n >= 0).length * 20;
  const update = progress(work, "self-test prompts", prompts.length * 20, log);
  update(completed);
  for (const [i, row] of prompts.entries()) {
    if (scores[i] >= 0) continue;
    let right = 0;
    for (const [j, p] of [
      ...row.should_trigger,
      ...row.should_not_trigger,
    ].entries()) {
      const expected = j < row.should_trigger.length;
      if ((await find(p)).includes(row.id) === expected) right++;
      completed++;
      if (j === 19) {
        saveScore(files[i], right);
        scores[i] = right;
      }
      update(completed, j === 19);
    }
  }
  return scores;
}

export async function selfTest(
  work: string,
  rows: Row[],
  evals: Map<string, Result>,
  model?: Models,
) {
  const excerpts = rows.map(({ s, body }) => ({
    s,
    body: decode(encode(body).slice(0, 400)),
  }));
  const context = scoringContext(excerpts, !!model);
  const vectors = new Float32Array(model ? rows.length * 384 : 0);
  if (model) {
    const update = progress(work, "shortlist embeddings", rows.length);
    update(0);
    for (const [i, { s }] of rows.entries()) {
      vectors.set(
        await embedTexts(work, [s.name + " " + s.description], model.embed),
        i * 384,
      );
      s.chunk_ids = [String(i)];
      update(i + 1);
    }
  }
  const router = new Router(
    rows.map((r) => r.s),
    undefined,
    model,
    vectors,
    (s) => excerpts[Number(s.chunk_ids[0])].body,
    undefined,
    () => true,
  );
  return scorePrompts(
    work,
    context,
    rows.map(({ s }) => evals.get(s.id)!),
    async (p) => (await router.find(p)).results.map((x) => x.id),
  );
}
