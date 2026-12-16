import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readPostings } from "./postings";
import { Worker } from "node:worker_threads";
import type { SkillRecord } from "./schema";
import { sha } from "./router";
import { Vocabulary } from "./vocabulary";
import { IntentModel } from "./intents";
import { parseRanker } from "./ranker";
import { AdaptiveIndex, buildPostings, type Chunk } from "./adaptive";

// The pipeline writes a compact array with id first. An unescaped
// double quote cannot appear in JSON string content, so this delimiter
// cannot split a skill body. Keep other layouts on the normal JSON path.
function chunkSource(raw: Uint8Array, starts: number[]) {
  const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  if (!starts.length) return JSON.parse(bytes.toString("utf8")) as Chunk[];
  return {
    length: starts.length,
    at(n: number): Chunk | undefined {
      if (starts[n] === undefined) return;
      const end = (starts[n + 1] ?? bytes.length) - 1;
      return JSON.parse(bytes.toString("utf8", starts[n], end));
    },
  };
}

function boundaries(raw: Buffer, digest?: string) {
  if (digest !== undefined && sha(raw) !== digest)
    throw Error("Corrupt chunk index");
  const starts: number[] = [];
  if (raw.subarray(0, 7).toString() === '[{"id":' && raw.at(-1) === 93) {
    starts.push(1);
    const delimiter = Buffer.from('},{"id":');
    let i = 0;
    while ((i = raw.indexOf(delimiter, i)) !== -1) {
      i += 2;
      starts.push(i);
    }
  }
  return starts;
}
export function prepareIndex(
  skills: SkillRecord[],
  file: string,
  digest?: string,
) {
  const raw = readFileSync(file);
  const starts = boundaries(raw, digest);
  const chunks = chunkSource(raw, starts);
  return { raw, starts, postings: buildPostings(skills, chunks) };
}

// Build in parallel with ONNX initialization. Source-only runtimes can
// still load the same verified index synchronously.
export async function loadIndex(
  runtime: string,
  skills: SkillRecord[],
  file: string,
  digest?: string,
) {
  const path = join(runtime, "index-worker.js");
  const cache = join(runtime, "postings.bin");
  const cached = () => {
    if (!existsSync(cache)) return;
    const raw = readFileSync(file);
    const postings = readPostings(readFileSync(cache), skills, raw);
    if (postings) return { raw, starts: boundaries(raw, digest), postings };
  };
  const data =
    cached() ??
    (existsSync(path)
      ? await new Promise<ReturnType<typeof prepareIndex>>(
          (resolve, reject) => {
            const worker = new Worker(path, {
              workerData: {
                skills: skills.map(
                  ({ id, name, description, tier, link_only, chunk_ids }) => ({
                    id,
                    name,
                    description,
                    tier,
                    link_only,
                    chunk_ids,
                  }),
                ),
                file,
                digest,
              },
              resourceLimits: { maxYoungGenerationSizeMb: 8 },
              execArgv: [],
            });
            worker.once("message", resolve);
            worker.once("error", reject);
            worker.once("exit", (code) =>
              reject(
                Error("Index worker exited before responding (" + code + ")"),
              ),
            );
          },
        )
      : prepareIndex(skills, file, digest));
  const weights = join(runtime, "intents.bin");
  const intents = existsSync(weights)
    ? new IntentModel(readFileSync(weights), skills)
    : undefined;
  const terms = join(runtime, "vocabulary.bin");
  const vocabulary = existsSync(terms)
    ? new Vocabulary(readFileSync(terms), skills)
    : undefined;
  const index = new AdaptiveIndex(
    skills,
    chunkSource(data.raw, data.starts),
    data.postings,
    intents,
    vocabulary,
    "capabilities" in data.postings ? data.postings.capabilities : undefined,
  );
  // A corrupt or incompatible ranker file is ignored, never trusted.
  const rankerFile = join(runtime, "ranker.json");
  if (intents && vocabulary && existsSync(rankerFile))
    index.ranker = parseRanker(readFileSync(rankerFile, "utf8"));
  return index;
}
