# Progress
M1 through M7 implemented to the extent recorded in BUILD_REPORT.md. Local checks passed before commit.
Current and next task: Operator runs docs/RUN_PIPELINE.md. Stop before M8 until the user confirms the catalog is built.
Known issues: Gitleaks missing on PATH. No production catalog or release. See BUILD_REPORT.md for outstanding verification, tool substitutions and CI scope.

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
