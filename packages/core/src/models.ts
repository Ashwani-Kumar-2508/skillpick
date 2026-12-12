import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { existsSync } from "node:fs";
export interface Models {
  embed: (text: string) => Promise<Float32Array>;
  rank: (q: string, text: string) => Promise<number>;
  close: () => Promise<void>;
}
export const names = [
  "Xenova/bge-small-en-v1.5",
  "Xenova/ms-marco-MiniLM-L-6-v2",
];
export async function models(
  dir: string,
  dist: string,
  modes: ("cpu" | "wasm")[] = ["cpu", "wasm"],
): Promise<Models | undefined> {
  if (
    !names.every((n) => existsSync(join(dir, n, "onnx/model_quantized.onnx")))
  )
    return;
  for (const mode of modes) {
    let embed: any, rank: any;
    try {
      const t = await import(pathToFileURL(join(dist, mode + ".mjs")).href);
      t.env.allowRemoteModels = false;
      t.env.localModelPath = dir;
      t.env.useFSCache = false;
      const opts = {
        dtype: "q8",
        local_files_only: true,
        session_options: { intraOpNumThreads: 2 },
      };
      embed = await t.pipeline("feature-extraction", names[0], opts);
      rank = await t.AutoModelForSequenceClassification.from_pretrained(
        names[1],
        opts,
      );
      const tokenizer = await t.AutoTokenizer.from_pretrained(names[1], opts);
      return {
        embed: async (text) =>
          (await embed(text, { pooling: "cls", normalize: true })).data,
        rank: async (q, text) => {
          const out = await rank(
            tokenizer(q, {
              text_pair: text,
              truncation: true,
              max_length: 512,
              padding: true,
            }),
          );
          return 1 / (1 + Math.exp(-out.logits.data[0]));
        },
        close: async () => {
          await embed.dispose();
          await rank.dispose();
        },
      };
    } catch {
      await embed?.dispose();
      await rank?.dispose();
      console.error(mode + " model initialization failed");
    }
  }
}
