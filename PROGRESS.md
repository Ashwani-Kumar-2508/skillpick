# Progress
M1 through M7 implemented to the extent recorded in BUILD_REPORT.md. Local checks passed before commit.
Current status: Local hybrid catalog repaired and verified on 2026-12-14. M8 diagnostics are complete. Independent release benchmarking is pending.
Known issues: Scanner availability depends on the PowerShell session. The local build is unsigned and unpublished. See BUILD_REPORT.md for outstanding verification, tool substitutions and CI scope.

## Follow-up 1. Audit edge cases and enforce per-package coverage
52 individual Vitest cases passed. See docs/TEST_MATRIX.md for mappings and production-only checks. Benchmark now uses the installed router and optional strict budgets.
Next task: Check GitHub Actions across all nine jobs.

## Follow-up 2. Keep all CI matrix results visible
GitHub Actions run 49009496493 passed all nine Windows, macOS and Ubuntu jobs with Node 20, 22 and 24. Added a job timeout and disabled fail-fast to retain diagnostics for every platform. Matrix assertion passed.
Next task: Close verification and tool coverage gaps, including scanner preflight.

## Follow-up 3. Verify tools, sources, offline encoders and mandatory scanner preflight
57 tests passed. Semgrep 1.188.0 and Gitleaks 8.30.1 passed temporary scanner controls. CPU and WASM retrieval smoke tests passed. See docs/VERIFICATION_GAPS.md for remaining dependencies. Gitleaks is in catalog/.work/scanner-check only.
Next task: Antigravity-first evaluation workflow and bounded optional Qwen runs.

## Follow-up 4. Default to Antigravity and limit optional Qwen batches
70 Vitest cases passed. Export-only snapshot exchange, source counts, invalid requeue, confirmation and local caps tested using opaque fixtures. No real evaluations generated.
Next task: Final full suite, isolated fixture dry run and PowerShell runbook.

## Follow-up 5. Complete fixture verification and Windows operator runbook
71 individual tests passed. Coverage core 97.33%, server 92.47%, CLI 87.96%. Real Semgrep and Gitleaks checks passed. The isolated 30-skill dry run stopped at two pending batches with zero evaluations. See BUILD_REPORT.md for release gates.
Next task: Operator follows docs/RUN_PIPELINE.md. Do not begin M8 until completion is confirmed.

## Production preflight repair, 2026-12-13

Fixed the failed run before ingestion. pnpm pipeline models downloaded and verified all eight pinned assets under catalog/models/Xenova. The second check reused the cache without downloads. Production now stops on missing or unusable models unless --keyword-only is explicit. Added fail-fast token, scanner, disk, model and source checks plus atomic GitHub ref resolution.

Former entry 20, Masriyan/Claude-Code-CyberSecurity-Skill, was removed. GitHub and git ls-remote both returned a 64-character object ID, the 40-character prefix returned HTTP 422, and the license was NOASSERTION. Pin refresh and sync reject unsupported IDs. The standalone preflight passed with 33 eligible repositories out of 36. Three entries lacked an allowed license. A session-scoped GitHub CLI token was used for verification only.

93 Vitest cases passed, plus lint, typecheck, build and fixture dry run. Core 97.33%, server 92.47%, CLI 87.96%. The temporary 30-skill run reached the handoff with two pending batches and no evaluations. Neither real ingestion nor generation ran.
Next task: Operator sets GITHUB_TOKEN in their own session and follows docs/RUN_PIPELINE.md. The actual qualifying skill count and production benchmarks remain unknown.

## 2026-12-13 | Inclusion policy and supply

The operator reported 589 of 1,200 eligible. Implemented tiered routing and loading, license inheritance and pinned hash-verified on-demand reads, defensive research opt-in, exact file deduplication, schema and Unicode recovery, safe internal links and a clean shortfall table with --allow-short for testing. High-risk offensive content stays restricted. Six ambiguous defanged samples now warn. The seven hard markers still block.

73 pins supplied 3,893 distinct candidate blobs with at least 25% headroom in every category before validation. See docs/CANDIDATES.md and catalog/build/EXCLUSIONS_SAMPLE.md for inventory limits and the provisional cached matches. The next production run will replace the preview. No production pipeline or eval generation ran.

Stopped an initial Vitest run that discovered upstream checkout tests. Moved an untracked validator scratch file to ignored catalog/.work/interrupted-validator.txt. Restricted discovery to project tests. Fresh production checkouts will use catalog/.work/pinned-repos for consistent Git line endings and long paths.

Windows verification passed with 115 cases, core 97.79%, CLI 86.88%, server 91.52%, typecheck, lint, build, both scanner controls and a 30-skill dry run. Two batches pending, zero completed and zero invalid. Production eligibility and final category totals remain unverified. See docs/RUN_PIPELINE.md.

## 2026-12-13 | Developer tool isolation

Moved the old clone directory intact to D:\skillkit-legacy-repos outside this checkout. New clones default to ~/.skillpick-pipeline/repos. SKILLPICK_REPOS_DIR overrides the location with a dedicated external absolute path. Preflight checks the cache volume. Git hooks, filesystem monitors and inherited system and global settings are disabled for ingestion. Removed the generated handoff copy from the index while preserving the local file. docs/ANTIGRAVITY.md remains the tracked source.

Restricted development tools and workspaces. Verified the Git index contains no catalog/.work paths. All 118 Vitest cases passed along with typecheck, lint, build, scanner controls and a synthetic Semgrep exclusion test outside Git. The source scan's single finding was the defanged evaluation marker. The six caution decisions are tested and documented in docs/SECURITY.md. No real pipeline or eval generation ran.

## 2026-12-13 | Eval diagnostics and checkout recovery

Added token-free `pnpm pipeline evals --check`. The check reads the exported snapshot and submissions, prints all violations and writes only VALIDATION_REPORT.json. Normal import repairs prompt formatting and preserves rejected originals and revisions. Updated the tracked Antigravity handoff and the ignored local INSTRUCTIONS.md copy.

Reproduced the original 51 failures across 24 active and 51 archived batches. The broad sensitive-text regex flagged 132 prompts in 50 batches. Skill names flagged 21 in eight batches, with seven batches overlapping. The revised rules pass 63 batches, including 39 archived submissions. The remaining 12 have 21 name matches, three URL schemes and two long numbers. No files in done, todo or invalid were changed. Review the report and restore reviewed submissions to done before importing as described in docs/RUN_PIPELINE.md.

Both legacy Git indexes match the pins. Ignoring CRLF still leaves 16 missing HashiCorp files and one missing Azure file, all on long paths consistent with Windows checkout limits. Cache verification now compares Git objects, tolerates CRLF-only changes and backs up modified directories before re-cloning. Verified with a local Git fixture. No real ingestion, import or generation ran.

Verification passed with 125 tests, typecheck and lint. The real validation-only command returned exit 1 for the 12 outstanding batches.

## 2026-12-14 | Frontend core recovery and resumable builds

Verified 1,200 skills, 80 tools, eight distinct standard local core skills, 75 accepted batches and zero pending or invalid batches. The original self-test took 71,201,960 ms. The archived build is in catalog/.work/core-recovery/original-build. Reused the 1,199 retained scores and vectors unchanged. Evaluated only the 20 prompts for garrytan/gstack/design-taste against the original shortlist (12 correct). It replaces alirezarezvani/claude-skills/social-content in the popular category. The Anthropic frontend skill stays link-only. Rebuilt the affected local indexes, attribution, report and manifest, verified 4,777 files and confirmed hybrid retrieval of the new core skill.

Saved 1,201 verified score checkpoints from the union of the original and repaired catalogs. The other 299 shortlist scores were never persisted by the original build. A future unchanged full run can compute those missing scores. No rebuild is needed for the repaired catalog. Generated artifacts and checkpoints remain local.

Full builds now check core coverage before self-testing and protect it through selection. Added stage progress, ETA, per-skill score checkpoints and reusable embedding blocks. See docs/RUN_PIPELINE.md for recovery instructions. All 129 tests, typecheck and lint passed.

## 2026-12-14 | M8 first comparison

Ran two hybrid routing profiles on 150 existing, family-separated evaluation prompts. See [M8 results](docs/M8_BENCHMARK.md). The faster candidate made more wrong first choices and remains opt-in. Fixed source benchmark model loading, added dataset checks and measured accuracy and latency in a single pass. Verified 133 tests, typecheck, lint, the original manifest hash and reuse of all 1,201 saved scores after adding the optional reranking limit. No pipeline run or catalog rebuild. The independent 150 golden and 50 no-match records are still missing.

## 2026-12-14 | M8 adaptive reranking

Implemented optional hybrid retrieval over existing chunk text and vectors, with short passage comparisons and explicit abstention on close scores. Use SKILLPICK_ADAPTIVE=1 for a local runtime or pnpm benchmark:diagnostic --adaptive --fresh for the additional sample. See [M8 benchmark results](docs/M8_BENCHMARK.md). On fresh families, 71/75 answered positives were correct, 75/150 positives went unanswered, one of 50 targeted negatives returned the excluded skill and warm p95 was 172 ms. Cold load and sampled memory exceeded the separate budgets. Global precision still needs externally authored labels. The catalog was unchanged and no pipeline ran. Verified 140 tests, typecheck and lint.

## 2026-12-14 | M8 coverage and startup

Reused the existing catalog and verified matching hashes for 550 evaluation prompts. Adaptive coverage rose from 46.25% to 49.75% on 400 positive tasks, with 93.47% positive-answer precision and 209 ms pooled warm p95. Added bounded longer-context checks, parallel index loading, native model loading, CLI help and version fixes, and process peak reporting. See [results and release checks](docs/M8_BENCHMARK.md). Startup memory still exceeds 350 MiB transiently. The adaptive profile is opt-in pending independent evaluation. No catalog pipeline or self-test ran. Verified 144 tests, 94.18% line coverage, typecheck, lint and a clean npm tarball installation with one WebAssembly fallback search.

## 2026-12-14 | Release candidate checks

Adaptive retrieval now defaults on for catalogs with chunks. The worker transfers one UTF-8 buffer and indexes offsets. Verified 4,777 manifest entries and eight standard core skills. An isolated Windows install with compressed native backends, portable fallback and host cache took 119.3 MiB excluding catalog data. A real installed search peaked at 279.5 MiB. CPU and WASM offline checks, 145 tests, coverage (92.53% lines), typecheck, lint, clean npm install and dependency audits passed. The npm archive is larger because it now includes platform libraries.

The protected release workflow verifies the signature and enforces independent benchmark and package checks before publishing. A separate manual workflow signs a candidate without publishing. A candidate signature cannot authorize a production catalog. Independent task sets, npm publisher authorization and final release approval are still required. See [the operator checks](docs/CONTRIBUTING.md).

The [first candidate signing run](https://github.com/Piyush01singh/skillpick/actions/runs/49353180183) verified the package signature for 11a7bdb. The Linux package check measured 107.3 MiB including the host cache. The 550-prompt diagnostic rerun measured 93.47% positive-answer precision, 49.75% coverage, 216 ms warm p95 and 313.2 MiB process peak. See [M8 results](docs/M8_BENCHMARK.md). GitHub attributed the earlier macOS cancellation to Arm runner capacity. The standard matrix uses Intel macOS and the manual test workflow also supports Apple Silicon.
