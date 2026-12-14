import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sha } from "../../core/src/router";
import { atomic } from "../../core/src/store";
import models from "./preview-models.json";

export async function fetchPreviewModels(root: string) {
  // Only download these eight build-time pins. Never use URLs from a catalog.
  try {
    for (const { path, url, bytes, sha256 } of models) {
      const target = join(root, path);
      if (existsSync(target) && sha(readFileSync(target)) === sha256) continue;
      const response = await fetch(url, {
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok || !response.body) throw Error("Model unavailable");
      const reader = response.body.getReader();
      const buffer = Buffer.alloc(bytes);
      let offset = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          if (offset + part.value.length > bytes)
            throw Error("Oversized model");
          buffer.set(part.value, offset);
          offset += part.value.length;
        }
      } finally {
        await reader.cancel();
      }
      if (offset !== bytes || sha(buffer) !== sha256)
        throw Error("Invalid model");
      atomic(target, buffer);
    }
  } catch {
    console.error(
      "Could not finish verified model downloads. Keyword search is available. Run skillpick update to retry.",
    );
  }
}
