# Build report
npm view skillpick returned 0.3.19. Using @piyush01singh/skillpick (registry returned 404 for that name). No skp on build PATH. npm controls global bin linking and cannot conditionally skip a colliding alias. Check before global install. No publishing authorized.
M2 benchmark harness provided. Prompt sets intentionally empty due to the explicit prohibition on generating skill eval prompts. Threshold 0.56 provisional until M8. Benchmark CLI currently measures keyword retrieval.

M3 and M4 limitations
- Contract tests cover SDK stdio and custom Skills requests. Full 2026 protocol negotiation and real clients unverified. No slash command registration. Tool schema and fixture response tested, long custom IDs could exceed response budget.
- User scope only. Direct Claude config edits for transactional backups. No SessionStart hook. Native installation supports UTF-8 files only. Doctor repair uses stored ownership, cannot recreate every deleted file. Backups retained locally. Check PATH for alias conflicts.
- Offline verification needs cosign and provisioned trust roots. Release identity pinned to v1.0.0, no live signed bundle yet. Signed commit check added in M7. Not all listed failure injections or platform combinations exercised.

M5 results and remaining work
- 30 input fixture skills, 22 selected with a smaller target. Mock outputs use opaque test tokens. Real pipeline and eval generation intentionally not run. Qwen smoke passed in 4.582 s at 3.98 tokens/s. Gitleaks missing. No model weights bundled yet.
- 30 GitHub pins, only allow-listed licenses qualify. Redirects or unresolved seeds excluded by metadata check include shadcn/ui, K-Dense-AI/claude-scientific-skills and sickn33/antigravity-awesome-skills. Diagram Design, Security Audit, I Have ADHD, Ponytail, Archify and Unslop lack verified originals. Exact eligible supply and core coverage unknown. No skills.sh data, popularity uses GitHub stars and freshness. No automatic typosquat classification beyond pinned identities. Static rules and local Semgrep patterns are conservative heuristics. License inheritance, nested exceptions and attribution require further verification before redistribution.
- 80 tool records selected using maintained repositories and available package metadata. Substitutions for Ralph Loop, CodeRabbit, Mobbin, Conductor, EGM, Git, Filesystem, Brave Search, Supabase, Postgres, AWS, Terraform, Figma, Datadog, PostHog, Linear, Jira, Slack, Stripe, Snyk, Hugging Face and Google Drive where official maintenance, license or package verification was incomplete. Generic verification flags, platform support, accounts, free tiers and setup instructions are incomplete outside RTK. Presence uses executable names only.
- Family grouping, compatibility and quality are heuristic. Exact quotas depend on eligible sources. Resume reuses validation and evals but recomputes scoring. No semantic validation of near misses. Keyword-only until models supplied. Real hybrid quality and performance require M8.
M6 Worker tested with a mock D1 binding. No hosted endpoint, retention job or deployment. Delivery requires an explicit HTTPS endpoint and opt-in.

## M7 local checks

20 tests passed on Windows with Node 22.16.0. Type checking, lint and the build passed. Vitest V8 line coverage measured 91.57% core, 94.68% server, 88.50% CLI, 91.01% combined. Tests use isolated temporary agent homes, including all paths in [the adapter table](docs/AGENTS.md). GitHub matrix results are available under Actions.

| Check | Measurement | Scope |
| --- | --- | --- |
| Router and tool schemas | 287 + 239 tokens | gpt-tokenizer |
| Three-result response | 127 tokens | fixture |
| Cold keyword lookup including index construction | 12.52 ms | 30 synthetic records |
| Warm p95 | 0.047 ms | 100 distinct fixture contexts |
| Packaged server startup after bundling | 153 to 503 ms | One observed run exceeded 500 ms |
| Idle server RSS | about 54.7 MiB | initialized stdio |
| Search RSS | 97.02 MiB | tsx fixture harness |
| npm pack --dry-run | 817,784 bytes compressed, 4,665,777 unpacked | 12 files, dependencies excluded |

No npm publication, production release, hosted Worker deployment, real repository ingestion or production eval generation was performed. Install footprint including dependencies and model performance on the target laptop remain unmeasured. No real counts by category, exclusions, source mix, pipeline timings, calibrated threshold or benchmark scores are available. The operator build produces catalog/build/REPORT.md. M8 requires that build.

### Release and integration gaps

The release workflow requires a draft asset and populated benchmarks. It writes the release git commit into the package and signed manifest, and the installer compares them. No live signing or trusted publishing test was performed. The weekly workflow proposes metadata changes and removes vanished, transferred, archived or relicensed pins. It does not build incremental template evals or a real catalog in CI. A benchmark run on every catalog PR requires a provisioned catalog artifact and benchmark sets. The current benchmark command uses keyword mode.

Updates verify the downloaded archive before activation. Old versions are retained beyond the previous pointer. A complete disk-full, quarantine, file-lock and interrupted-update matrix remains outstanding. Missing or corrupt installs may require restoring local backups. Offline model imports passed but inference was not exercised with actual BGE or MiniLM weights. The default implementation has heuristic checks, no claim of comprehensive security screening, and no guarantee that 26 currently allow-listed source pins will yield enough qualifying skills. The release should remain blocked until these checks are completed.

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

## Follow-up verification

The current [gap register](docs/VERIFICATION_GAPS.md) supersedes the original M5 and M7 gap lists above. Restored 19 of the 22 substitutions. CodeRabbit, Mobbin and Brave Search remain excluded. The 80 records include alternatives. Hosted Figma and Linear use public vendor maintenance proxies. EGM is interpreted as Google's Elephant Goldfish Model and Conductor as the Gemini extension. There are 37 source pins. Unslop remains ambiguous.

Semgrep CE 1.188.0 and SHA-256 verified Gitleaks 8.30.1 passed the isolated scanner controls. Gitleaks is available only in an ignored workspace scratch directory unless separately installed. Both pinned retrieval encoders produced valid output with network disabled on native ONNX and WASM. No real skill ingestion, evaluation generation or publication occurred. The benchmark command now uses the built router. Production acceptance checks are separate from fixture tests.
