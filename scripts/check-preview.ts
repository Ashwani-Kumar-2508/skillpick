import { resolve } from "node:path";
import { fetchPreviewModels } from "../packages/cli/src/preview-models-download";

// The preview archive excludes models. Fetch verified copies for CI only.
await fetchPreviewModels(resolve("catalog/build"));
