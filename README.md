# skillpick

A local skill router for coding agents. A small installed skill asks a stdio MCP server for up to three relevant skills, then loads bundled files locally. [Link-only entries](docs/SECURITY.md) fetch verified files from pinned GitHub commits on demand. Search does not require an API key. The router never runs skill scripts or installs suggested tools.

**Development build.** The local 1,200-skill hybrid catalog is unsigned and unpublished. The npm package excludes catalog data and models. The [M8 diagnostic](docs/M8_BENCHMARK.md) uses existing skill evaluations. Independent release testing is still pending.

## Try the code

Use Node 20 or newer and pnpm 10.28.0.

```sh
git clone https://github.com/Piyush01singh/skillpick.git
cd skillpick
pnpm install --frozen-lockfile
pnpm test
node dist/cli.js --help
node dist/cli.js --version
```

On Windows use pnpm.cmd when script execution is restricted. Tests create temporary agent homes. To build real data follow the [Windows pipeline runbook](docs/RUN_PIPELINE.md). Only the operator should start the real catalog run.

## Test the existing local catalog

From a checkout with `catalog/build` and its local models, run these after `pnpm build`. They require no token, agent configuration, or global installation.

```powershell
pnpm exec tsx scripts/release.ts check
pnpm exec tsx scripts/try-catalog.ts "Create a GitHub Actions workflow for CI and CD" "Write a blameless incident postmortem with timeline, root cause and action items" "What is the capital of France?"
```

The first command checks local file hashes and catalog counts. It cannot authenticate a release. The second runs adaptive retrieval against your local build, with the research pack disabled. Supply each task as a separate quoted argument. Look for `engine: hybrid`, a useful first match for the first two requests and an empty result for the last. The first search includes startup in a separate timing field. These examples are smoke tests only.

## Try adaptive retrieval

The CLI and MCP server default to adaptive retrieval when the catalog includes chunks. Set `SKILLPICK_ADAPTIVE=0` and restart to use the original profile. Unset it to restore adaptive routing. Adaptive search uses the local models and a matching chunk index. The first search expands the matching platform libraries under `~/.skillpick/runtime` and verifies their hashes. No native download or install script is required. Keep the MCP server running for repeated searches. Each standalone CLI invocation starts a new process.

## After a signed release exists

Check that neither binary name conflicts with another program before installation. Use cosign with local trust material for offline signature checking. A release package and its catalog must match.

```sh
npm install -g @piyush01singh/skillpick@1.0.0
skillpick install --agent codex --dry-run
skillpick install --agent codex --offline-bundle ./offline.zip
skillpick doctor
skillpick search "frontend design" --json
skillpick list
skillpick uninstall --agent codex --keep-data
```

Restart the selected agents after configuration changes. Without an offline bundle, install requests the latest GitHub release if there is no current catalog. Search falls back to keyword-only when local models cannot load. English tasks work best. The confidence threshold awaits calibration.

[Agent setup](docs/AGENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Privacy](docs/PRIVACY.md) · [Contributing](docs/CONTRIBUTING.md) · [Verification log](docs/VERIFIED.md)
