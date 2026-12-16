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
        session_options: {
          intraOpNumThreads: 1,
          enableCpuMemArena: false,
          enableMemPattern: false,
        },
      };
      embed = await t.pipeline("feature-extraction", names[0], opts);
      rank = await t.AutoModelForSequenceClassification.from_pretrained(
        names[1],
        opts,
      );
      const tokenizer = await t.AutoTokenizer.from_pretrained(names[1], opts);
      return {
        embed: async (text) => {
          const out = await embed(text, {
            pooling: "cls",
            normalize: true,
            truncation: true,
            max_length: 256,
          });
          const data = new Float32Array(out.data);
          out.dispose?.();
          return data;
        },
        rank: async (q, text) => {
          const inputs = tokenizer(q, {
            text_pair: text,
            truncation: true,
            max_length: 256,
            padding: true,
          });
          const out = await rank(inputs);
          const logit = out.logits.data[0];
          out.logits?.dispose?.();
          for (const v of Object.values(inputs) as { dispose?: () => void }[])
            v?.dispose?.();
          return 1 / (1 + Math.exp(-logit));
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
