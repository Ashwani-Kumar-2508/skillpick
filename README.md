# skillpick

A local skill router for coding agents. A small installed skill asks a stdio MCP server for up to three relevant skills, then loads bundled files locally. [Link-only entries](docs/SECURITY.md) fetch verified files from pinned GitHub commits on demand. Search does not require an API key. The router never runs skill scripts or installs suggested tools.

**Development build.** The production catalog and npm release do not exist yet. This checkout has 30 pinned source repositories, 80 candidate tool records and a synthetic test catalog. The production target is 1,200 vetted skills. See [build status](BUILD_REPORT.md) before relying on a feature.

## Try the code

Use Node 20 or newer and pnpm 10.28.0.

```sh
git clone https://github.com/Piyush01singh/skillpick.git
cd skillpick
pnpm install --frozen-lockfile
pnpm test
node dist/cli.js version
```

On Windows use pnpm.cmd when script execution is restricted. Tests create temporary agent homes. To build real data follow the [Windows pipeline runbook](docs/RUN_PIPELINE.md). Only the operator should start the real catalog run.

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
