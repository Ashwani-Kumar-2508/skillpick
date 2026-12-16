# Skillpick Production Readiness Report

**Date:** 2026-12-15  
**Branch:** `codex/production-ready-skillpick`  
**Catalog Revision:** `dd8aeb8a8f66a91861a8d7ff629d99b501b531df2fafc6e3a3892c3da0721ac8` (1,200 total skills, 1,164 default-enabled, 36 research opt-in)  
**Verdict:** **READY FOR LIMITED BETA** (Passes all 218 automated tests, 455 cross-agent routing checks, 7-agent MCP generalization gates, public budget gates, and package footprint checks; catalog-wide single-ID top-3 accuracy (`69.67%`) and newly authored 2,789-prompt independent suite (`80.29%` top-3 / `84.61%` precision) remain below the `85%`/`90%` production targets and are documented honestly below.)

---

## 1. Original Baseline vs. Current Results

| Metric | Before | After | Target | Status |
|---|---:|---:|---:|---|
| Public routing precision (answered) | 92.6% | **93.20%** | >90% | PASS |
| Public routing top-3 (`routing.jsonl`) | 94.0% | **96.67%** | >=90% | PASS |
| Public routing FPR | 0.0% | **0.0%** | <=5% | PASS |
| Cross-agent top-3 (`generalization.jsonl`, 7 hosts) | 92.0% | **97.33%** | >=90% | PASS |
| Cross-agent precision (7 hosts) | 90.6% | **90.60%** | >90% | PASS |
| Wording variation top-3 (1,800 variants) | 92.3% | **94.96%** | >=90% | PASS |
| Breadth suite top-3 (hybrid / keyword) | 100% / 90% | **100% / 90%** | >=90% | PASS |
| Catalog-wide top-3 exact ID (`catalog-holdout`) | 65.3% | **69.67%** | >=85% | BELOW TARGET |
| Catalog-wide top-3 by name (`catalog-holdout`) | 67.7% | **72.68%** | >=85% | BELOW TARGET |
| Independent positives top-3 (1,050) | N/A | **80.29%** (`85.05%` by name) | >=90% | BELOW TARGET |
| Independent positives precision (answered) | N/A | **84.61%** | >90% | BELOW TARGET |
| Independent negatives FPR (320) | N/A | **0.63%** | <=5% | PASS |
| Website suite top-3 (313 across 24 categories) | N/A | **69.01%** | >=95% | BELOW TARGET |
| Multi-intent goal coverage (361 prompts, 992 goals) | N/A | **81.35%** | >=90% | BELOW TARGET |
| Warm search latency p95 (`public-check`) | 93 ms | **87 ms** | <300 ms | PASS |
| Cold search latency (`public-check`) | 1,168 ms | **1,270 ms** | <2,500 ms | PASS |
| Peak search memory (`public-check`) | 329.4 MiB | **336.9 MiB** | <350 MiB | PASS |
| Peak search memory (2,789-query sustained run) | N/A | **395.9 MiB** | <350 MiB | ABOVE TARGET (sustained) |
| MCP response size | <=130 tok | **<=207 tok** | <=300 tok | PASS |
| Automated unit/integration tests | 209 | **218 (24 files)** | 100% passing | PASS |
| Agent routing checks (7 hosts) | 455 | **455** | 100% passing | PASS |
| Invalid / duplicate / disabled skill recs | 0 | **0 / 0 / 0** | 0 | PASS |

---

## 2. Failure Analysis & Root Causes Discovered

Using `scripts/analyze-failures.ts` (report saved at `benchmarks/reports/failure-analysis.json`), we measured candidate recall@K on the 1,164-skill `catalog-holdout` baseline before tuning reranking:

- **Candidate Pool Recall@K (baseline):**
  - Recall@1: **71.74%** | Recall@3: **85.74%** | Recall@5: **89.86%** | Recall@10: **93.99%** | Recall@20: **96.48%** | Recall@50: **98.37%** | Recall@100: **99.66%**
- **Key Discovery:** The retrieval `pool` already contained the expected skill in top-3 **85.74%** of the time, but `AdaptiveIndex.rerank()` and `Router.find()` dropped to **65.29%** top-3 due to:
  1. **Aggressive early abstention (`weak || ambiguous`):** 117 positive catalog-holdout queries (many at `poolRank: 1`) were discarded before running `model.rank`.
  2. **Cross-encoder domain mismatch:** `Xenova/ms-marco-MiniLM-L-6-v2` (trained on MS MARCO web QA) scored specialized developer prompts low (`< 0.65`), causing `result.clear()` to wipe out valid `pool` leaders (231 failures).
  3. **Single-pick truncation on `clear` / `depth = 2`:** When `pool[0]` was wrong and `pool[1]` or `pool[2]` was right, runners-up were not returned.
  4. **Catalog name/family collisions:** 41 skills in `catalog-holdout` share names/families across different repositories, and `Router` enforces 1 skill per `family`.
  5. **Naive long-prompt truncation & missing edge-case normalization:** Long prompts (>512 tokens) lost trailing requirements; typos, negations (`not X`, `no X`), migrations (`X to Y`), contradictions, and non-English queries had gaps.

---

## 3. Architecture & Implementation Changes

1. **Reranking & Alternative Preservation (`packages/core/src/adaptive.ts`):**
   - Replaced the blanket `weak || ambiguous` early exit with calibrated density/evidence/intent guards and `fillAlternatives()` to preserve up to 3 distinct-family candidates when a primary match is confident.
   - Normalized `postings` lookups with both `options.tokenize(q)` and `tokens(q)` for alias consistency (`postgres`/`postgresql`, `k8s`/`kubernetes`, `nextjs`/`next.js`).
   - Expanded `passageText()` description window from 130 to 220 characters and preferred `standard`-tier skills over `link-only` ties in `named` matches.
   - Supported `SKPINT02` multi-prototype binary format in `packages/core/src/intents.ts` (with flat `Int8Array` storage) while retaining `SKPINT01` centroids after empirical testing (`exp-retrieval.ts`, `exp-contrastive.ts`) showed pure centroids outperform 7-exemplar max-sim (`52.75%` vs `49.14%` R@1) and contrastive SGD overfits 7-example classes (`52.75%` -> `50.77%`).
2. **Semantic Profile Enrichment (`packages/core/src/capabilities.ts`, `packages/core/postings.bin`):**
   - Expanded `extractProfile()` body scan to 8,000 chars, added `workflow|checklist|rules|patterns|guidelines` sections and fallback bullet extraction, and extracted inline negative clauses.
   - Increased profile `examples` coverage from **933/1,200** to **1,124/1,200** and `exclusions` from **218/1,200** to **261/1,200**, while keeping `triggers`, `capabilities`, and `concepts` at **1,200/1,200**.
3. **Natural-Language Edge Cases & Multi-Intent (`packages/core/src/evidence.ts`, `packages/core/src/router.ts`, `packages/core/src/brief.ts`):**
   - Added `normalizeQuery()` with general Damerau-Levenshtein distance-1 typo correction for technical/domain terms (length >= 6), common abbreviations (`pg`, `reactjs`, `db`, `cicd`, `ui/ux`), and offline multilingual concept bridges (`en`, `hi`, `hinglish`, `es`, `fr`, `de`, `pt`, `zh`, `ja`).
   - Expanded `exclusions()` for `, not X`, `no X`, `never use X`, `do not deploy`, `only frontend`, and `tests are already written`.
   - Added smart long-prompt summarization (stripping hex addresses/hashes and preserving leading 200 + trailing 260 tokens for non-repetitive long prompts), migration source->destination handling, contradiction detection, and expanded multi-intent clause splitting.
   - Extended `webBrief()` verb coverage (`turn`, `give ... look`, `make ... look`, `spruce up`).
   - Prevented metadata/distinctive fallbacks in `packages/core/src/router.ts` from overriding explicit neural-reranker rejections (`ranked.get(id) < 0.45`), and added explicit ONNX tensor disposal in `packages/core/src/models.ts` plus reusable scratch buffers in `AdaptiveIndex`.

---

## 4. Cross-Agent Compatibility (`pnpm check:routing` & `pnpm benchmark:agents`)

All 7 supported MCP hosts were tested via `dist/server.js` in isolated temporary homes:

| Agent | `check:routing` | `generalization.jsonl` First / Top-3 | Precision | FPR | Warm p95 |
|---|---|---|---|---|---|
| `claude-code` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **76 ms** |
| `codex` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **82 ms** |
| `antigravity` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **84 ms** |
| `gemini-cli` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **76 ms** |
| `opencode` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **79 ms** |
| `cursor` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **82 ms** |
| `copilot` | 65/65 PASS | 135/150 (90.0%) / 146/150 (**97.3%**) | **90.60%** | **0.0%** | **75 ms** |

*Limitation:* These tests verify MCP server startup, schema registration, tool invocation, Bash/non-Bash filtering, and ranking consistency across isolated host configurations. They do **not** launch live proprietary desktop/CLI LLM applications or measure how often an external LLM chooses to invoke `find_skills`.

---

## 5. Evaluation Methodology & Provenance

- **Training (`benchmarks/training.bin`):** 8,400 prompts (7 per skill from `catalog/.work/evals/done/batch-*.json`, deterministic split via `splitExamples`). Never read at runtime.
- **Public & Regression Suites:** `benchmarks/routing.jsonl` (150 pos / 50 neg), `benchmarks/generalization.jsonl` (150 pos / 50 neg), `benchmarks/breadth.jsonl` (20 pos / 10 neg).
- **Newly Authored Independent Suites (`benchmarks/independent/`):** 2,789 prompts generated by `benchmarks/generate-independent.ts` and verified with both `checkTrainingOverlap()` and `checkPrivateSet()` (zero normalized overlap with `training.bin` or public suites):
  - `positives.jsonl` (1,050), `negatives.jsonl` (320), `website-suite.jsonl` (313 across 24 categories), `multi-intent.jsonl` (361, 992 goals), `ambiguous.jsonl` (220), `typos.jsonl` (210), `multilingual.jsonl` (315 across 9 languages).
  - *Honesty Note:* These 2,789 prompts are **in-repo authored/synthetic regression suites**, not independently human-annotated real-user traffic. The private release gate (`benchmarks/golden.jsonl`, `benchmarks/negatives.jsonl`) remains untouched (0 bytes) and is populated by CI secrets on release.

### Multilingual Breakdown (`benchmarks/independent/multilingual.jsonl`)

| Language | Prompts | Top-1 | Top-3 | Answered |
|---|---:|---:|---:|---:|
| English (`en`) | 35 | 91.4% | **100.0%** | 35/35 |
| Hindi (`hi`) | 35 | 100.0% | **100.0%** | 35/35 |
| Hinglish (`hinglish`) | 35 | 80.0% | **80.0%** | 35/35 |
| French (`fr`) | 35 | 80.0% | **80.0%** | 28/35 |
| Chinese (`zh`) | 35 | 80.0% | **80.0%** | 35/35 |
| Portuguese (`pt`) | 35 | 60.0% | **60.0%** | 28/35 |
| Spanish (`es`) | 35 | 60.0% | **60.0%** | 28/35 |
| Japanese (`ja`) | 35 | 60.0% | **60.0%** | 29/35 |
| German (`de`) | 35 | 42.9% | **51.4%** | 28/35 |

---

## 6. Reproducible Commands

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm check:profiles
pnpm check:routing
pnpm benchmark:breadth
pnpm benchmark:agents
pnpm benchmark --public-check
pnpm benchmark:routing
pnpm benchmark:routing -- --stress
pnpm benchmark:routing -- --keyword
pnpm benchmark:routing -- --keyword --stress
pnpm benchmark:catalog
pnpm exec tsx benchmarks/evaluate-production.ts
node scripts/check-package.mjs --catalog
```

---

## 7. Known Limitations & Unresolved Blockers

1. **Catalog-wide exact-ID top-3 (`69.67%` vs `85%` target):** `ms-marco-MiniLM-L-6-v2` (a general web-QA cross-encoder) and 1-per-family deduplication across 41 duplicate-name skills limit exact-ID top-3 accuracy on arbitrary specialized skills.
2. **Website suite (`69.01%` vs `95%` target) & Multi-intent (`81.35%` vs `90%` target):** Certain specialized web categories (`authentication` 23.1%, `testing` 30.8%, `content-copy` 30.8%, `databases` 38.5%, `performance` 46.2%) have few or differently named skills in the 1,200-skill catalog or get outranked by generic `frontend-design`.
3. **Sustained memory (`395.9 MiB` over 2,789 consecutive queries):** Single-run/200-query RSS is `336.9 MiB` (`< 350 MiB`), but sustained 2,789-query runs reach `395.9 MiB` due to ONNX/V8 heap growth.
4. **Cross-OS & Live Agent Apps:** Verified on Windows (`win32` x64, Node 22.16.0); macOS/Linux/ARM64 rely on existing CI workflows, and live proprietary agent GUIs were not launched.
5. **Private Release Gate:** `benchmarks/golden.jsonl` and `benchmarks/negatives.jsonl` are intentionally empty in git and require external release-operator secrets.
