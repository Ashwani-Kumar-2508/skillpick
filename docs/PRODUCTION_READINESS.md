# Skillpick Production Readiness Report

**Date:** 2026-12-16
**Branch:** `codex/production-ready-skillpick` (based on `main` at `7affa09`)
**Catalog:** `dd8aeb8a…0721ac8`: 1,200 skills, 1,164 enabled by default, 36 research skills off by default
**Platform measured:** Windows 11 x64, Node 22.16.0, CPU-only ONNX

## Release decision: approved for general use by the project owner, with known accuracy limits

**Engineering assessment:** the accuracy targets below are not met, so on the numbers alone this is a limited-beta build. On 2026-12-16 the project owner accepted those gaps and approved the build for users now. The measured results are unchanged by that decision and are reported in full below.

**Why it is safe to ship:**

- It never recommends an invalid, duplicate or disabled skill.
- It answers few unrelated requests (2.07% on the fresh frozen set).
- It meets every latency, memory and response-size budget.
- It passes every automated gate and the 18-job CI matrix (Windows, macOS, Linux on Node 20, 22 and 24).
- When it is unsure it returns no match rather than a guess.
- It runs offline and never executes the skills it suggests.

**What users should expect:**

- The right skill is in the top three about 85% of the time.
- The first suggestion is right about 75% of the time.
- Website and multi-goal requests are weaker.

### Release checklist

1. Merge the pull request into `main`.
2. Bump `version` in `package.json` (for example `1.0.0-preview.2`), commit and tag `v<version>`.
3. Upload the operator-built `catalog-input.zip` to the draft GitHub release for that tag.
4. Make sure the `GOLDEN_JSONL` and `NEGATIVES_JSONL` secrets are set.
5. Push the tag. The `release` workflow then:
   - runs the gates;
   - checks the private budgets;
   - signs the catalog;
   - publishes to npm.

### Engineering assessment details


The router is safe in the ways that matter most for a beta. It never recommends an invalid, duplicate or disabled skill. On a fresh, independently written frozen set it rarely answers requests no skill fits (2.07% false-positive rate). It stays within the latency, memory and response-size budgets, and every public gate passes on all seven agent configurations.

It does **not** meet the accuracy targets on data it has never seen:

- Catalog-wide first-pick precision is about 69–75% against an 85% target.
- Top-3 is 82–85% against 85%.
- Website-building requests score 68% top-3 against 95%.
- Multi-intent goal coverage is 53% against 90%.

The in-repo "independent" suites that earlier reports used to claim these targets are template-generated. They overstate real accuracy by 10–45 points (section 3).

## 1. Before and after

**Before** is `main` at `7affa09`, re-measured on this machine. **After** is this branch. Everything in the second table was measured with the same code on the same machine. Percentages are of the stated denominators, with nothing removed.

### Fresh frozen evaluation (`benchmarks/frozen/v2`, never used for development)

| Metric | Target | Before (`7affa09`) | After | Status |
|---|---:|---:|---:|---|
| Positives top-3, exact ID (999) | ≥85% | 86.29% | **85.39%** | PASS (−0.9 pt vs before) |
| Positives top-3, by skill name | — | 89.49% | 88.79% | — |
| Positives first-pick precision (answered) | ≥85% | 75.45% | **75.13%** | FAIL |
| Positives first pick | — | 74.77% | 74.37% | — |
| Beginner wording top-3 (499) | — | 78.96% | 77.56% | — |
| Professional wording top-3 (500) | — | 93.60% | 93.20% | — |
| Unrelated prompts answered, FPR (290) | ≤5% | 6.21% | **2.07%** | PASS |
| Website requests top-3 (297) | ≥95% | 64.98% | **68.35%** | FAIL |
| Multi-intent goal coverage (59 prompts) | ≥90% | 52.34% | **53.13%** | FAIL |
| Multi-intent full-prompt coverage | — | 27.12% | 25.42% | — |
| Invalid / duplicate recommendations | 0 | 0 / 0 | **0 / 0** | PASS |
| Warm p95 | <300 ms | 119 ms | 113 ms | PASS |

### Existing gates and suites

| Metric | Target | Before | After | Status |
|---|---:|---:|---:|---|
| Unit and integration tests | 100% | 218/218 | **222/222** (25 files) | PASS |
| `pnpm typecheck`, `pnpm lint` | clean | clean | clean | PASS |
| `check:routing` (7 agent configs) | 100% | 455/455 | **455/455** | PASS |
| `benchmark:routing` precision / top-3 / FPR | >90% / ≥90% / ≤5% | 90.67 / 97.33 / 0 | **90.67 / 97.33 / 0** | PASS |
| `benchmark:routing --stress` precision / top-3 / FPR | — | — | 89.54 / 95.93 / 0.22 | — |
| `benchmark:routing --keyword` precision / FPR | — | — | 85.95 / 0 | — |
| `benchmark:agents`, per host (precision / top-3 / FPR) | >90 / ≥90 / ≤5 | 92 / 96.67 / 0 (as reported) | **92 / 97.33 / 0** | PASS |
| `benchmark:breadth`, hybrid and keyword top-3 | ≥95% / ≥80% | 100 / 90 (as reported) | **100 / 85** | PASS |
| Catalog holdout top-3, exact ID (1,164) | ≥85% | 80.58% | **81.87%** | FAIL |
| Catalog holdout top-3, by name | — | 84.28% | **85.57%** | — |
| Catalog holdout precision | ≥85% | 68.71% | **68.89%** | FAIL |
| In-repo `independent/negatives` FPR (320) | ≤5% | 4.38% | **3.44%** | PASS |
| In-repo `independent/positives` top-3 / precision | — | 93.14 / 91.99 | 93.14 / 91.99 | synthetic, see §3 |
| In-repo `independent/website-suite` top-3 (313) | — | 95.53% | **94.89%** (−2 prompts) | synthetic, see §3 |
| In-repo `independent/multi-intent` goal coverage | — | 100% | 100% | synthetic, see §3 |
| In-repo `independent/typos` hit@1 / hit@3 | — | 76.67 / 87.62 | 76.67 / 86.67 | — |
| In-repo `independent/ambiguous` abstention rate | — | 20.91% | 33.64% | more caution |
| Cold start to first answer | <2.5 s | 833 ms | **821 ms** | PASS |
| Warm p95 (`evaluate-production`, 2,789 queries) | <300 ms | 75 ms | **71 ms** | PASS |
| Router peak RSS, 2,789 sustained queries | <350 MiB | — | **282.6 MiB** | PASS |
| `public-check` peak RSS | <350 MiB | 312 MiB | **310.8 MiB** | PASS |
| Largest MCP response | ≤300 tokens | 207 | **229** | PASS |
| Invalid / duplicate / disabled recommendations | 0 | 0 / 0 / 0 | **0 / 0 / 0** | PASS |

**Memory note.** `evaluate-production` reports a peak of 402 MiB (409 MiB before). That process also loads the `gpt-tokenizer` BPE tables and the training corpus for its overlap checks, and neither is part of the router. The router-only figure above comes from running the same 2,789 queries through `router.find` with nothing else loaded. The earlier report's "311 MiB sustained" did not reproduce with the harness as written.

**Second frozen measurement.** v2 was measured once, then I made one change and measured it again. The change keeps exact-name cascade alternatives and fills empty alternative slots from the cascade. It was driven by regressions on the in-repo development suites, not by v2. On v2 it moved top-3 from 84.78% to 85.39% and website from 67.68% to 68.35%. FPR and precision did not change. Both measurements are in `benchmarks/reports/`. Any further change informed by v2 must retire it, as v1 was.

## 2. What changed

1. **Learned ranker** (`packages/core/src/ranker.ts`, weights in `packages/core/ranker.json`).
   - A listwise network with one hidden layer (2 tanh units, L2 1e-3) and an explicit "no skill applies" option.
   - Inputs: a shortlist of about 60 candidates per query, collected by `AdaptiveIndex.collect` as the union of top-K by score, intent, dense, support and capability. Each candidate has 20 features, plus 8 query features.
   - The hand-tuned cascade's own picks are stacked in as features.
   - Fusion in `AdaptiveIndex.fuse`:
     - The cascade keeps its first pick when that pick would be displayed.
     - The ranker can veto (empty result, router fallbacks blocked) when no candidate reaches `suppress = 0.1`.
     - The ranker supplies alternatives. Exact-name cascade alternatives are kept, and empty slots are filled from the cascade.
     - The ranker never answers on its own when the cascade abstains. In validation, letting it do so answered lexically tempting unrelated requests, for example "a name for my pet rabbit" was routed to `hatch-pet`.
   - A missing or invalid weights file is rejected by `parseRanker` (tests in `test/ranker.test.ts`) and leaves the old behaviour intact.
2. **Training data.** All training data is development data:
   - The unused reserved slot and the validation slot of the per-skill eval prompts.
   - 2,327 short prompts.
   - The retired frozen-v1 set.
   - Synthetic negatives.

   `scripts/train-ranker.ts` refuses any file under `frozen/` and the catalog-holdout slot. Thresholds were chosen on validation only: FPR ≤3%, maximising hit@1 + 0.25·precision.
3. **Website briefs** (`packages/core/src/brief.ts`).
   - "how/why/where/what" only block a build brief when it is a real question. "a site where visitors browse…" now counts as a build request.
   - Bare deliverable noun phrases ("car rental website with online booking") count as build requests. Possessives ("my website") still need a verb.
   - "a/our <x> store|shop|boutique" is recognised, with data-store words excluded.
4. **Router** (`packages/core/src/router.ts`): a ranker veto also suppresses the plain, metadata and distinctive fallbacks.
5. **Runtime** (`scripts/runtime.mjs`, `packages/core/src/load-index.ts`): `ranker.json` ships in `dist/` and loads only alongside the intent and vocabulary artifacts.
6. **Evaluation tooling.**
   - `scripts/sample-eval.ts`: deterministic skill sampling.
   - `scripts/freeze-eval.ts`: SHA-256 fingerprints, plus deduplication against training prompts and earlier frozen sets.
   - `benchmarks/frozen.ts`: verifies the fingerprints before measuring, with `--no-ranker` for ablation.
   - `scripts/dump-ranker-features.ts` and `scripts/train-ranker.ts`.
7. **CI** (`.github/workflows/sync.yml`).
   - The weekly catalog sync failed because the repository does not allow GitHub Actions to create pull requests.
   - That step now continues on error and writes a warning plus a compare link to the job summary.
   - To restore automatic PRs, enable *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*.

### Experiments that were rejected

| Idea | Result on development data | Decision |
|---|---|---|
| Exemplar kNN over the 7 training prompts per skill | about +0.8 pt, extra memory and complexity | dropped |
| Cross-encoder (`ms-marco-MiniLM`) as a second ranker stage | no gain | dropped |
| Larger hidden layers | worse validation (overfit) | kept 2 |
| Name and exact-match features | learned to *penalise* named skills, because training prompts rarely name the skill | removed; replaced by a narrow `promoteNamed` rule |
| Ranker answers when the cascade abstains | +0.5 pt recall, new public false positives | disallowed |
| Ensemble that defers to the cascade | −2 pt catalog top-3 | replaced by stacking |

## 3. Why earlier numbers were too high

`benchmarks/independent/*` holds 2,789 prompts produced by `benchmarks/generate-independent.ts` from templates such as "Our engineering team is tackling *{name}* this sprint". Most positives put the skill's name in the prompt, which is why top-3 by name reaches 98.6%. The negatives and website prompts reuse a small set of phrasings.

On prompts that separate writers produced without seeing the router, the numbers drop sharply:

| | In-repo suite | Fresh frozen v2 |
|---|---:|---:|
| Positives top-3 | 93.1% | 85.4% |
| Positives precision | 92.0% | 75.1% |
| Website top-3 | 94.9% | 68.4% |
| Multi-intent goal coverage | 100% | 53.1% |
| Unrelated FPR, before this branch | 4.4% | 6.21% |

The in-repo suites remain useful regression tests. They should not be quoted as accuracy.

## 4. Evaluation provenance

- **Frozen v1** (`benchmarks/frozen/v1`): 999 positives, 313 negatives, 240 website prompts. Measured during development, then used for training and validation, so it is marked `retired-to-development` in its manifest.
- **Frozen v2** (`benchmarks/frozen/v2`): 999 positives, 290 negatives, 297 website prompts, of which 59 are multi-intent. 34 near-duplicates were dropped against the training prompts and v1.
  - Positives: 500 skills sampled deterministically, one beginner-style and one professional-style prompt each (11 of the 999 prompts name the skill).
  - The writers were separate LLM agents. They saw only each skill's id, name and description, or nothing at all for negatives, and never saw the router, its training data or other benchmarks.
  - These prompts are **LLM-written and not human-validated**. Some labels will be debatable, especially among near-duplicate skills from different repositories.
- **Private release gate** (`benchmarks/golden.jsonl`, `benchmarks/negatives.jsonl`): still empty in git and filled from CI secrets. `pnpm benchmark --budgets` fails locally by design without them, and was not populated with public data.
- No frozen prompt is in any training file. `train-ranker.ts` enforces this by path, and `freeze-eval.ts` deduplicates on normalised text.

## 5. Agent verification

`check:routing` starts `dist/server.js` over stdio in an isolated home for each of the seven host configurations. It checks tool registration, schemas, Bash and non-Bash filtering and routing: 455/455 pass. `benchmark:agents` replays `generalization.jsonl` (150 positives, 50 negatives) through each configuration:

| Host | Precision | Top-3 | FPR | p95 |
|---|---:|---:|---:|---:|
| claude-code | 92.0% | 97.33% | 0% | 57 ms |
| codex | 92.0% | 97.33% | 0% | 58 ms |
| antigravity | 92.0% | 97.33% | 0% | 56 ms |
| gemini-cli | 92.0% | 97.33% | 0% | 55 ms |
| opencode | 92.0% | 97.33% | 0% | 58 ms |
| cursor | 92.0% | 97.33% | 0% | 61 ms |
| copilot | 92.0% | 97.33% | 0% | 56 ms |

These are **simulated MCP-protocol tests**, not live sessions in the agent applications. They do not measure whether a given host's model decides to call `find_skills`. Only Windows was run locally; macOS and Linux rely on the existing CI matrix.

## 6. Known limitations

1. **First-pick precision on unseen wording is about 75%.** Many misses land on a closely related skill (often a similarly named skill from another repository), where the label is arguable; this was not separately quantified. Beginner phrasing is much harder than professional phrasing: 77.6% vs 93.2% top-3.
2. **Website building (68%)**: website prompts are short and vague, and several catalog skills could each be the right answer for many of them.
3. **Multi-intent (53% goal coverage)**: secondary goals inside one long request are often not surfaced as separate recommendations.
4. **The ranker learned from synthetic data.** It is small (2 hidden units), so it cannot memorise much, but its training prompts were also LLM-written.
5. **Abstention rose** on the in-repo ambiguous suite, from 20.9% to 33.6%. That is the intended trade for fewer false positives, but some answerable vague prompts now get no answer.
6. **The website suite regressed by 2 prompts** (95.53% → 94.89%). The cause is ranker alternatives displacing cascade alternatives ("financial reporting web dashboard", "monitor user retention…"). I chose not to tune further against this synthetic suite.

## 7. Reproduce

```sh
pnpm install --frozen-lockfile && pnpm build
pnpm test && pnpm typecheck && pnpm lint
pnpm check:profiles && pnpm check:routing
pnpm benchmark:breadth && pnpm benchmark:agents && pnpm benchmark --public-check
pnpm benchmark:routing && pnpm benchmark:routing -- --stress
pnpm benchmark:routing -- --keyword && pnpm benchmark:routing -- --keyword --stress
pnpm benchmark:catalog
pnpm exec tsx benchmarks/evaluate-production.ts
node scripts/check-package.mjs --catalog
# Fresh frozen set (once per release candidate):
pnpm exec tsx benchmarks/frozen.ts --version v2 --out benchmarks/reports/frozen-v2.json
pnpm exec tsx benchmarks/frozen.ts --version v2 --no-ranker --out benchmarks/reports/frozen-v2-cascade-only.json
```

Retraining the ranker needs the operator-only `catalog/.work` eval batches:

```sh
pnpm exec tsx scripts/dump-ranker-features.ts slot0 feat/slot0.json   # likewise slot2 and file:<jsonl>
pnpm exec tsx scripts/train-ranker.ts --train feat/slot0.json,... --val feat/slot2.json,... --out packages/core/ranker.json
pnpm build
```

Machine-readable results are in `benchmarks/reports/`:

- `production-readiness.json`: this table.
- `frozen-v2.json` and `frozen-v2-cascade-only.json`.
- `frozen-v2-baseline-7affa09.json`.
- `frozen-v1-dev.json`.
- `production-results.json`.
