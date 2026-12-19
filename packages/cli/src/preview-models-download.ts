import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sha } from "../../core/src/router";
import { atomic } from "../../core/src/store";
import { downloadFile, progress } from "./download";
import models from "./preview-models.json";

export async function fetchPreviewModels(root: string) {
  // Only download these eight build-time pins. Never use URLs from a catalog.
  try {
    for (const { path, url, bytes, sha256 } of models) {
      const target = join(root, path);
      if (existsSync(target) && sha(readFileSync(target)) === sha256) continue;
      const buffer = await downloadFile(url, path, bytes);
      progress("Verifying " + path);
      if (buffer.length !== bytes || sha(buffer) !== sha256)
        throw Error("Invalid model");
      atomic(target, buffer);
    }
  } catch {
    console.error(
      "Could not finish verified model downloads. Keyword search is available. Run skillpick update to retry.",
    );
  }
}
