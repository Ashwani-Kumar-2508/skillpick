# Build the catalog on Windows

Only run this from a trusted checkout. Use a separate non-administrator account or disposable VM with enough free space for pinned repositories. Keep credentials out of files. The process fetches public GitHub data and reads untrusted repository files. It does not run their scripts.

## Prerequisites

Use Node 20 or newer, pnpm 10.28.0, Git, Semgrep CE and Gitleaks. Gitleaks was missing on the build PC. Get the Windows binary from [Gitleaks releases](https://github.com/gitleaks/gitleaks/releases), verify its checksum, extract it and add its directory to PATH. The scanner checks must both pass. Use a read-only GitHub token in the process environment for API rate limits if needed.

```powershell
Set-Location D:\skillkit
node --version
git --version
semgrep --version
gitleaks version
pnpm.cmd install --frozen-lockfile
pnpm.cmd test
```

## Optional hybrid search

Before the first run, place verified int8 model files under catalog\models\Xenova\bge-small-en-v1.5 and catalog\models\Xenova\ms-marco-MiniLM-L-6-v2. Each requires config.json, tokenizer.json, tokenizer_config.json and onnx\model_quantized.onnx. See VERIFIED.md for sources and license caveats. Without both, the pipeline reports keyword-only mode. No automatic model downloads.

## Start or resume

```powershell
Set-Location D:\skillkit
pnpm.cmd pipeline
pnpm.cmd pipeline status
```

The first pass can take hours. Repeating it reuses pinned checkouts and accepted validation checkpoints. If a pin, filter or override changes, run `pnpm.cmd pipeline --from validate`. Missing, unlicensed and unsafe inputs are excluded. If fewer than 1,200 qualify, add independently verified sources with owner ID, category, SPDX license and commit in catalog/sources.yaml. Never lower the safety checks. Do not run two pipeline processes at once.

## Antigravity external results (default)

When the command pauses, read catalog\.work\evals\INSTRUCTIONS.md. Open the INSTRUCTIONS.md file in Antigravity. Assign it only the remaining todo batches. Run pnpm.cmd pipeline evals to validate and import completed files without generating more. Only send public skill excerpts that you have permission to share. Put matching JSON filenames in done, with the same batch and IDs. Never put credentials or personal data into results. Valid files are retained. Failed ones move to invalid and reappear in todo. Run the pipeline again to validate. The done directory can be committed, so check every file before staging it.

```powershell
Get-Content catalog\.work\evals\INSTRUCTIONS.md
Get-ChildItem catalog\.work\evals\todo -Filter *.json | Measure-Object
pnpm.cmd pipeline
pnpm.cmd pipeline status
```

## Optional small Qwen fallback

Start this in another PowerShell window and leave it open until generation finishes. Stop it with Ctrl+C.

```powershell
& D:\Qwen\llama\llama-server.exe -m D:\Qwen\models\Qwen3-4B-heretic-Q4_K_M.gguf --host 127.0.0.1 --port 18089 -a skillpick-qwen --reasoning off -np 2 -c 16384
```

In the repository window run the following commands. Local mode is optional. At the measured 3.98 tokens/s it can take about 54 minutes for just one full batch. The default cap is five pending batches. Confirm the printed estimate or pass --yes. Local mode uses two workers and two retries per failure. Set SKILLPICK_CONCURRENCY to 1 for one worker. Failed rows fall back to templates. Invalid batches still need external correction.

```powershell
$env:SKILLPICK_LLM_URL = 'http://127.0.0.1:18089/v1'
$env:SKILLPICK_LLM_MODEL = 'skillpick-qwen'
pnpm.cmd pipeline evals --local --max-batches 1
pnpm.cmd pipeline status
```

For template fallback without a model use `pnpm.cmd pipeline evals --template`. These commands only process exported batches. Finish with pnpm.cmd pipeline --from evals.

## Finish

```powershell
pnpm.cmd pipeline
pnpm.cmd pipeline status
Get-Content catalog\build\REPORT.md -TotalCount 15
```

Check the report for exactly 1,200 skills and 80 tools, no outstanding evals, and all eight core skills. A local manifest is unsigned. Do not use it for a production install. If successful, send the finish prompt saying the catalog is built and requesting M8. If a stage fails, share the stage and redacted error instead. No release is published by these commands.
