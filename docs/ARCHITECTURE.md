# Architecture

The workspace shares dependencies and build tooling at the root. The published CLI and stdio entry points live in dist. The MCP server loads the active mirrored catalog on first use. It exposes find_skills, load_skill, read_skill_file, suggest_tools and skill_feedback. Skills manifests list per-file digests. Only exact listed URIs resolve.

MiniSearch indexes the skill name, description, family and triggers. When local weights and vectors exist, normalized BGE embeddings add dense candidates. The router combines top-50 lists using reciprocal rank fusion with k=60, checks agent compatibility, blocked IDs and script support, then reranks up to 20 candidates. The final score weights relevance at 70%, stack context at 15% and quality at 15%, with a pin bonus. Family, chain and conflict rules reduce the result to three or fewer. The provisional threshold is 0.56. Non-ASCII queries receive a confidence penalty.

In hybrid mode `AdaptiveIndex.rerank` runs the hand-tuned cascade first, then a small learned ranker (`packages/core/src/ranker.ts`, weights in `packages/core/ranker.json`, copied to `dist/ranker.json`). The ranker scores a shortlist of about 60 candidates from 20 retrieval signals plus the cascade's own picks, with an explicit "no skill applies" option. It can veto an answer when no candidate clears `suppress`, and it reorders alternatives, but it never answers when the cascade abstains. A missing or invalid weights file leaves the cascade unchanged. Retrain with `scripts/dump-ranker-features.ts` then `scripts/train-ranker.ts`; both refuse frozen evaluation data.

The session cache uses a digest of the normalized task and context. The process schedules model disposal after ten idle minutes. The initial model import tries ONNX CPU, then a WASM runtime. Without usable weights it stays local in keyword-only mode.

An installation journal records byte snapshots for crash recovery. Config and lock writes use temporary files in the destination directory. Catalog versions are addressed by manifest digest. An update verifies the signed manifest and every member before switching the current pointer. The update and install locks serialize writes.

The pipeline scans pinned checkouts, records accepted skills, shortlists, exchanges evaluation batches, then measures routing and builds the catalog. Build artifacts and model files are ignored by Git. Full release quality can only be measured after an operator build.
