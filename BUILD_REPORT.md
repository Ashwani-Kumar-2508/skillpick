# skillpick 1.0.0 build report

## Current status

The local follow-up checks passed on Windows. The operator still needs to run the real catalog build. No real evals, real ingestion, model-generated prompts, publishing, hosted deployment or changes to live agent configs were made in this follow-up. The synthetic fixture tests use opaque labels.

- Package name is @piyush01singh/skillpick because npm view skillpick returned 0.3.19. Both skillpick and skp are declared. No collision was present on the build PC. npm cannot conditionally skip just one link. Check both commands before global installation.
- Agent paths and source evidence are in [VERIFIED.md](docs/VERIFIED.md). The [gap register](docs/VERIFICATION_GAPS.md) identifies every previous tool substitution and remaining operator action.
- **73 source pins, 80 tool entries.** Restored 19 requested tools. CodeRabbit, Mobbin and Brave Search remain excluded under the maintenance and free-use checks. Conductor means the Gemini extension and EGM means Elephant Goldfish Model. The Linear and Figma maintenance checks use public vendor proxies. Unslop still needs an unambiguous canonical URL.
- Full catalog counts, categories, exclusions, stage timings, eval mix and acceptance metrics are unknown until the operator run. Supply and safety checks may leave fewer than 1,200 eligible skills. Do not publish the development artifacts.

## Inclusion follow-up

The operator reported 589 eligible skills for a 1,200 target. The [candidate inventory](docs/CANDIDATES.md) now counts 3,893 distinct SKILL.md blobs. Each of ten categories reaches at least 125% of its target before validation. Forks and known aggregate lists were filtered. Metadata cannot certify individual file authorship or the number that will pass. No production build was run in this follow-up.

[Security tiers](docs/SECURITY.md) separate caution, licensing and opt-in defensive research. High-risk offensive workflows remain restricted. Exact duplicates are collapsed by file paths and SHA-256. A short build prints category gaps and stops before eval export unless explicitly allowed for testing. The [sample](catalog/build/EXCLUSIONS_SAMPLE.md) contains 70 redacted line references from targeted searches in cached upstream files. Six rules have ten examples each, Unicode has three and secret markers have seven. These are provisional matches. The previous run left no per-file scanner or validation log. Actual exclusions are recorded on subsequent runs.

All 13 defanged marker fixtures are detected. Seven trigger rejection. Six demonstrate ambiguous indicators alone and yield warnings under the requested caution policy. Vitest discovery is restricted to test/**/*.test.ts after an interrupted run collected third-party tests from cached repositories. One temporary validator file was moved out of the checkout. New checkouts use an external cache with long paths and no automatic CRLF conversion. Project tooling excludes all of catalog/.work. Git tracks docs/ANTIGRAVITY.md as the handoff source. The isolated Semgrep control verifies ignored synthetic files independently of Git. See [developer isolation and fixture decisions](docs/SECURITY.md).

## Tests

118 individual Vitest cases passed, up from 20 before the audit. Parameterized examples are counted individually. TypeScript, ESLint and the bundle build passed. The line thresholds are enforced independently. The [matrix](docs/TEST_MATRIX.md) maps the cases and lists separately gated production checks.

| Vitest V8 line coverage | Percent |
| --- | ---: |
| Core | 97.79 |
| Server | 91.52 |
| CLI | 86.88 |
| Combined | 92.86 |

[Audit CI](https://github.com/Piyush01singh/skillpick/actions/runs/49009496493) and [evaluation workflow CI](https://github.com/Piyush01singh/skillpick/actions/runs/49011436553) passed all nine combinations of Windows, macOS and Ubuntu with Node 20, 22 and 24. The latter also exercises both real scanners in isolated Linux CI. See [Actions](https://github.com/Piyush01singh/skillpick/actions) for subsequent commits.

## Scanner and fixture verification

Preflight fails before ingestion if either Semgrep CE or Gitleaks cannot run. Windows checks used Semgrep 1.188.0 and SHA-256 verified Gitleaks 8.30.1 in an ignored workspace directory. The clean control passed. Semgrep produced caution and Gitleaks blocked the secret control. Gitleaks and Semgrep were both available on PATH for the latest preflight and fixture run. See the [PowerShell runbook](docs/RUN_PIPELINE.md).

The separate dry run used both scanners on 30 temporary skills, paused at the external handoff with two todo batches, zero done, zero invalid and all three source counts zero, and removed its temporary files. The integration test separately exercises scoring, validation, deduplication, exclusion, resume, and output with a reduced 22-record target and mock labels. The dry run used temporary data only.

## Models and workflow

Antigravity external files are primary. The importer validates them without starting a model. Local Qwen is optional and capped at five pending batches per invocation unless explicitly changed. The previous loopback JSON smoke test measured 3.98 tokens/s over 4.58 seconds with the local Qwen3 GGUF and reasoning off. At an assumed 640 generated tokens per skill, one full batch is roughly 54 minutes excluding overhead. Small runs require confirmation unless --yes is supplied. Template fallback is available for remaining work.

Pinned 8-bit retrieval encoders passed native ONNX and WASM checks with fetch disabled. The checks verified normalized 384-dimensional embeddings and a finite reranker probability. These are encoder smoke tests only. Confirm redistribution rights for converted models before release.

## Measurements and release gates

Prior fixture measurements used 287 router tokens, 239 tool-schema tokens and 127 response tokens. Cold keyword search was 12.52 ms and warm p95 was 0.047 ms. Packaged startup varied between 153 and 503 ms, so the strict startup budget remains open. Idle RSS was about 54.7 MiB and the fixture search harness used 97.02 MiB. The earlier npm pack dry run contained 12 files and 4,665,777 unpacked bytes excluding dependencies.

The benchmark command now uses the built router. The externally authored 150 golden and 50 negative records, real hybrid measurements, 90% precision target, threshold calibration, signed release validation and complete installation footprint remain outstanding. Run the operator gates in [TEST_MATRIX.md](docs/TEST_MATRIX.md) after those inputs exist. No production quality claim is implied by synthetic results.

### Install commands after publication

Windows PowerShell, with cosign and trust roots provisioned

```powershell
Get-Command skillpick,skp -ErrorAction SilentlyContinue
npm.cmd install --global @piyush01singh/skillpick@1.0.0
skillpick.cmd install --offline-bundle .\offline.zip
skillpick.cmd doctor
```

macOS and Linux with the same prerequisites

```sh
command -v skillpick
command -v skp
npm install --global @piyush01singh/skillpick@1.0.0
skillpick install --offline-bundle ./offline.zip
skillpick doctor
```

If either binary name is already in use, avoid overwriting it. For the unpublished checkout, use the build and fixture instructions in [README](README.md).
