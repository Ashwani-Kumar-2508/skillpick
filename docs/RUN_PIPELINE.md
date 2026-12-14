# Build skillpick on Windows PowerShell

Run these commands yourself from a trusted checkout. **Antigravity is the default evaluator.** No LLM runs during the initial export. Qwen and templates are optional ways to fill remaining batches. Use one pipeline process at a time. Allow space for shallow clones and the catalog mirror. Do not run upstream scripts.

## 1. Set GITHUB_TOKEN

Use a read-only token with public repository metadata and contents access. The secure prompt keeps the token out of the command history. Use the same PowerShell session for the build. Never put the token in source files or give it to Antigravity.

```powershell
Set-Location D:\skillkit
$env:GITHUB_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'GitHub read-only token' -AsSecureString)).Password
if (-not $env:GITHUB_TOKEN) { throw 'A GitHub token is required for this runbook.' }
```

## 2. Preflight and isolated check

Use Node 20 or newer, pnpm 10.28.0 and Git. Semgrep CE and Gitleaks must both be on PATH. Install [Semgrep CE](https://semgrep.dev/docs/getting-started/quickstart) with `pipx install semgrep` or extract a verified [Gitleaks release](https://github.com/gitleaks/gitleaks/releases) and add its directory to PATH if needed.

```powershell
node --version
git --version
pnpm.cmd --version
pnpm.cmd install --frozen-lockfile
if ($LASTEXITCODE) { throw 'Dependency installation failed.' }
pnpm.cmd build
if ($LASTEXITCODE) { throw 'Build failed.' }
pnpm.cmd pipeline preflight
if ($LASTEXITCODE) { throw 'Fix the first failed check before continuing.' }
pnpm.cmd pipeline --dry-run
if ($LASTEXITCODE) { throw 'Fixture check failed.' }
```

Preflight stops on the first blocking problem. It checks the token, both scanner executables, disk space on the catalog volume, both retrieval models, and source eligibility through GitHub. The disk check requires at least 1 GiB free as a starting floor. Allow additional space for repositories, vectors and output. Token authentication is verified when contacting GitHub. The separate dry run scans 30 temporary fixtures and stops with two pending batches. It does not need a GitHub token or model downloads.

### Model cache

Normal preflight and all production stages automatically download missing or corrupt files for Xenova/bge-small-en-v1.5 and Xenova/ms-marco-MiniLM-L-6-v2 from pinned Hugging Face revisions. Each model needs four files including the quantized ONNX weights. The pipeline verifies all eight SHA-256 digests and runs local embedding and reranking checks. It prints both absolute paths under D:\skillkit\catalog\models\Xenova. No Qwen server is needed.

To populate or repair just the model cache after building the project, run the following. This command needs 128 MiB of free space and no GitHub token.

```powershell
pnpm.cmd pipeline models
if ($LASTEXITCODE) { throw 'Check Hugging Face access, proxy settings, disk space and write permissions.' }
```

Cached files with matching digests are reused offline. An invalid download does not replace the existing file. The previous .work/model-check directory is separate and is no longer a manual copy step. An unavailable model stops production. Only if you deliberately want a keyword-only catalog, append `--keyword-only` to **each** preflight, production and resume command, including `pnpm.cmd pipeline --from evals --keyword-only`. This flag does not bypass scanners, disk or source checks. Do not redistribute weights until licensing is confirmed.

### External clone cache

New clones go to `%USERPROFILE%\.skillpick-pipeline\repos` on Windows or `~/.skillpick-pipeline/repos` elsewhere. Preflight checks disk space on both the catalog and cache volumes and prints the resolved location. To choose another volume, set this before preflight in the same PowerShell session.

```powershell
$env:SKILLPICK_REPOS_DIR = 'D:\skillpick-pipeline\repos'
```

Use a dedicated absolute directory outside the checkout. Overlapping directories and links back into this repository are rejected. Keep earlier caches separate. Git checks HEAD against the pinned commit and the index tree against its Git tree object. A Git diff against the pin ignores CR at line endings. Missing, edited or extra files (including ignored files), changed index trees and incomplete clones trigger a fresh shallow fetch with long paths enabled and core.autocrlf=false. The old directory stays beside the replacement with a .modified-UUID suffix. If a fresh checkout fails verification, inspect the logged error and local filesystem constraints. Never run tests, package managers or formatters in a clone. Git uses isolated settings for public checkouts. If the network needs a proxy, use the environment settings for this session. See [security checks](SECURITY.md).

### Source pins

Each entry in catalog/sources.yaml must identify a public repository, numeric owner ID and category. The commit field accepts a full SHA, short hash, tag or branch name. Quote numeric-looking tags. Preflight checks refs via GitHub and atomically writes resolved 40-character commit SHAs back to the same file. Review changes with `git diff -- catalog/sources.yaml`. Unavailable repositories, unsupported 64-character object IDs, forks and changed ownership are skipped with a warning. Missing, unclear or non-allow-listed licenses produce [link-only entries](SECURITY.md). See [candidate counts by category](CANDIDATES.md) for the pinned inventory. Eligibility is measured after validation and exact file deduplication. A malformed YAML document, invalid credentials, exhausted API quota or no eligible repositories stops the run. Never shorten a 64-character object ID to 40 characters.

## 3. Run pnpm pipeline

This is the first real ingestion command. It reads GitHub metadata, checks pinned repositories and scans eligible skill directories. The initial pass can take hours. The first build under this policy uses a fresh external clone cache with Git long paths enabled and automatic CRLF conversion disabled for reproducible file hashes. Allow disk space for another checkout. Windows may require Developer Mode for repositories containing symlinks. Old records are ignored. It pauses when external results are needed.

```powershell
pnpm.cmd pipeline
if ($LASTEXITCODE) { throw 'Check the reported pipeline error.' }
pnpm.cmd pipeline status
```

Re-run the same command after an interruption. If fewer than 1,200 remain, the command prints a category shortfall table and exits successfully before export. Stop here and check `catalog/build/EXCLUSIONS_SAMPLE.md`. Add original sources in the deficient categories and use `pnpm.cmd pipeline --from validate`. For an isolated shortfall test use `pnpm.cmd pipeline --dry-run --allow-short`. Without `--dry-run`, `--allow-short` processes real sources and permits a reduced test catalog. Never release one. Never disable the scanners to fill a quota. The export preserves batch order across resumes. If the shortlist must change, back up the previous eval directory outside the repository before restarting with `--from shortlist`.

## 4. Use Antigravity first

Open Antigravity separately, without sharing the token-bearing terminal or granting access to unrelated files. Only share approved public excerpts. Assign the instructions file and remaining todo files, or a specific batch range. Do not ask the agent to run the pipeline. The [standalone instructions](ANTIGRAVITY.md) describe the exact JSON contract and handling of untrusted text.

```powershell
$evalDir = Join-Path $PWD 'catalog\.work\evals'
Get-Content -LiteralPath (Join-Path $evalDir 'INSTRUCTIONS.md')
Get-ChildItem (Join-Path $evalDir 'todo') -Filter 'batch-*.json' | Measure-Object
```

In Antigravity, give this instruction.

> Follow catalog/.work/evals/INSTRUCTIONS.md. Process the assigned todo batches only. Write complete matching JSON files to done. Leave all other files untouched. Report the filenames completed and any blockers.

Wait for file writes to finish. Check submissions before import. This command also works offline without GITHUB_TOKEN, scanners, models or a repository cache.

```powershell
pnpm.cmd pipeline evals --check
```

The check reads the exported inputs.json snapshot and source metadata. For each batch it prefers done/batch-NNN.json, then done/batch-NNN.rejected.json, then legacy invalid/batch-NNN.json. Numbered older revisions are ignored. Only catalog/.work/evals/VALIDATION_REPORT.json is written. Exit 1 indicates failures or an execution error. The console and report include each rule, skill ID and original prompt where available. Treat both as private. Counts are violations, so a prompt may appear more than once.

A passing archive still needs to be copied to the ordinary done filename before import. Review the file paths in the report, copy passing archived results for current todo batches and fix failing prompts using [the handoff rules](ANTIGRAVITY.md). Preserve originals. Recheck, then import with no local generation. Only import persists mechanical prompt repairs.

```powershell
pnpm.cmd pipeline evals
if ($LASTEXITCODE) { throw 'Check the import error.' }
pnpm.cmd pipeline status
```

Counts for todo, done and invalid refer to batches. Import renames a rejected submission to done/batch-NNN.rejected.json and requeues its input. Earlier rejections move to batch-NNN.rejected.1.json, .2.json and so on. Invalid can overlap todo. An accepted correction clears the active invalid marker. The sources object counts **skills** by agent, local and template. Keep real results and credentials out of unreviewed commits. If todo is zero and invalid is zero, skip directly to step 7.

## 5. Optional small Qwen run

At 3.98 generated tokens per second, one 20-skill batch is roughly 54 minutes at 640 output tokens per skill. Retries, longer responses and prompt processing can increase that estimate. Five full batches can take about 4.5 hours. Prefer one batch or skip this step.

Start the local server in a separate PowerShell window without GITHUB_TOKEN. Leave it running only while needed.

```powershell
& D:\Qwen\llama\llama-server.exe -m D:\Qwen\models\Qwen3-4B-heretic-Q4_K_M.gguf --host 127.0.0.1 --port 18089 -a skillpick-qwen --reasoning off -np 2 -c 16384
```

In the original repository window run the following. Review the time estimate and type y to proceed. Enter or n cancels. The default is five **pending** batches. Use a positive integer with --max-batches. Only add --yes if you intend to skip confirmation.

```powershell
$env:SKILLPICK_LLM_URL = 'http://127.0.0.1:18089/v1'
$env:SKILLPICK_LLM_MODEL = 'skillpick-qwen'
$env:SKILLPICK_CONCURRENCY = '1'
pnpm.cmd pipeline evals --local --max-batches 1
pnpm.cmd pipeline status
```

At most two workers are used. A failed local row is retried twice before template fallback. A failed validation leaves the batch pending. Stop llama-server with Ctrl+C in its window when finished.

## 6. Template fallback for remaining batches

Skip this step if you want Antigravity to finish the remaining batches. This mode does not start Qwen or change accepted results.

```powershell
pnpm.cmd pipeline evals --template
if ($LASTEXITCODE) { throw 'Check the fallback error.' }
pnpm.cmd pipeline status
```

Return any invalid batches to Antigravity. Continue only once no pending or invalid batches remain.

## 7. Finish from evals

The final pass rechecks upstream eligibility, imports completed results, scores the shortlist and builds the mirror. No new evals are generated by this command.

```powershell
pnpm.cmd pipeline --from evals
if ($LASTEXITCODE) { throw 'Review the reported stage before continuing.' }
pnpm.cmd pipeline status
Get-Content .\catalog\build\REPORT.md -TotalCount 25
Remove-Item Env:GITHUB_TOKEN
```

Require a fresh report with 1,200 skills and 80 tools, all eight core skills, zero todo and zero invalid. Local output is unsigned. Do not publish or install an unsigned bundle. After success, tell the coding agent the catalog is built and request M8. If blocked, share only the stage and a redacted error. Remove the token from the session when stopping early as well.

### Monitor and resume a build

Watch the original terminal or run `pnpm.cmd pipeline status` in a second terminal. The `lastProgress` field shows the last stage, completed units, total, percentage, estimated seconds left in that stage and the UTC update time. For a lighter check, read `catalog/.work/progress.json`. It is a snapshot, so it can remain after a process exits. A previous manifest can also remain visible during a rebuild.

The scanner prints its final partial batch. Shortlist embeddings, self-test prompts, mirror embeddings and indexing report separately. The self-test reports after each skill or after about 15 seconds at the next prompt boundary. The first estimate appears after new work finishes. Progress includes reused scores and the estimate uses only work done this session.

If a run stops during scoring or indexing, keep the work directory and repeat `pnpm.cmd pipeline --from evals` with the same settings after the old process exits. The command rechecks upstream inputs. Each finished set of 20 prompts is saved atomically under `catalog/.work/self-test`. Only an interrupted skill needs to restart when all prior inputs match. Prompt edits invalidate that skill. Changes to the ordered routing candidates, excerpts, routing implementation or model identity can invalidate all scores. The embedding cache under `catalog/.work/embeddings` reuses matching vector blocks. Both caches check for corruption. Keep them local.

A full production shortlist must cover all eight core roles with distinct standard, locally available skills before self-testing begins. Final selection preserves coverage, replacing a non-core skill in the same category when possible. Inspect the core IDs in REPORT.md. If a saved shortlist lacks an eligible candidate, review source coverage and back up the eval directory before regenerating the shortlist. Do not change link-only or caution tiers to fill a slot.
