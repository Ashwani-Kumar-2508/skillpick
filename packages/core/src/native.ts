import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { InferenceSession } from "onnxruntime-common";
import { names, type Models } from "./models";

// The pinned encoders share one BERT vocabulary. Open their quantized
// graphs by path so the JS heap never holds copies of both model files.
export async function nativeModels(
  dir: string,
  dist: string,
): Promise<Models | undefined> {
  const files = names.map((n) => join(dir, n, "tokenizer.json"));
  if (!files.every((f) => existsSync(f))) return;
  const sessions: InferenceSession[] = [];
  const close = async () => {
    await Promise.all(sessions.splice(0).map((s) => s.release()));
  };
  try {
    if (!readFileSync(files[0]).equals(readFileSync(files[1]))) return;
    const backend = "onnxruntime-node";
    const t = await import(pathToFileURL(join(dist, "cpu.mjs")).href);
    const ort: typeof import("onnxruntime-common") =
      t.ortNative ?? (await import(backend));
    t.env.allowRemoteModels = false;
    t.env.localModelPath = dir;
    t.env.useFSCache = false;
    const tokenize = await t.AutoTokenizer.from_pretrained(names[0], {
      local_files_only: true,
    });
    for (const name of names) {
      sessions.push(
        await ort.InferenceSession.create(
          join(dir, name, "onnx/model_quantized.onnx"),
          {
            intraOpNumThreads: 2,
            enableCpuMemArena: false,
            enableMemPattern: false,
          },
        ),
      );
    }
    async function run(session: InferenceSession, q: string, text?: string) {
      const inputs: Record<string, { data: BigInt64Array; dims: number[] }> =
        tokenize(q, {
          text_pair: text,
          truncation: true,
          max_length: 512,
          padding: true,
        });
      const feeds = Object.fromEntries(
        Object.entries(inputs).map(([k, v]) => [
          k,
          new ort.Tensor("int64", v.data, v.dims),
        ]),
      );
      return session.run(feeds);
    }
    return {
      async embed(q) {
        const data = (await run(sessions[0], q)).last_hidden_state.data;
        if (!(data instanceof Float32Array) || data.length < 384)
          throw Error("Invalid embedding");
        const cls = data.slice(0, 384);
        const length = Math.hypot(...cls);
        return cls.map((x) => x / length);
      },
      async rank(q, text) {
        const logits = (await run(sessions[1], q, text)).logits.data;
        return 1 / (1 + Math.exp(-Number(logits[0])));
      },
      close,
    };
  } catch {
    await close();
    // Optional CPU backend unavailable. Store retries the portable loader.
    return;
  }
}
