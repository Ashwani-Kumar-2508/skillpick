# Skillpick

**Describe a coding task. Skillpick finds a guide your AI coding assistant can use.**

A skill is a short guide for a specific job. Say you want tests to run on every pull request. Instead of searching through folders or remembering a skill name, ask in plain English. Skillpick can suggest a GitHub Actions guide and explain why it fits.

> [!TIP]
> **Found Skillpick useful?** Give this repo a ⭐ **Star** to help others find it.
> For release notifications, choose **Watch → Custom → Releases → Apply** at the top of this page.

## Try it in a minute

You need [Node.js](https://nodejs.org/) 20 or newer, [pnpm](https://pnpm.io/installation) 10, and Git.

```sh
git clone https://github.com/Piyush01singh/skillpick.git
cd skillpick
pnpm install --frozen-lockfile
pnpm demo "Run tests on every pull request with GitHub Actions"
```

You should see `github-actions`, the words that matched, and a tip about where to put your workflow.

Try two more tasks.

```sh
pnpm demo "Test a login form with Playwright"
pnpm demo "Write an incident postmortem"
```

The demo searches three sample guides by keyword. It needs no API key and leaves your coding assistant’s settings alone.

## Why use Skillpick?

- **Save time.** Ask for the job you want done. Skillpick suggests up to three guides and explains each match.
- **Keep your prompt local.** Search runs on your computer. Some guides download from GitHub when you open them.
- **Stay in control.** Skillpick can return no match. It never runs a guide’s scripts or installs suggested tools.

## Can I use it with my coding assistant?

The **demo is available now**. The full 1,200-skill catalog and npm package have not been released yet. Cloning this repo gives you the demo and source code.

Skillpick includes integrations for Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, OpenCode, and Antigravity. See the [agent setup guide](docs/AGENTS.md) for supported settings and the [Releases page](https://github.com/Piyush01singh/skillpick/releases) for availability.

<details>
<summary>Already have the local catalog and models?</summary>

Run these commands from the repository root.

```sh
pnpm build
pnpm exec tsx scripts/release.ts check
pnpm exec tsx scripts/try-catalog.ts "Create a GitHub Actions workflow for CI and CD"
```

The check verifies local file hashes and counts. The search uses the full catalog without changing your agent settings.

</details>

[Privacy](docs/PRIVACY.md) · [Security](docs/SECURITY.md) · [Benchmarks](docs/M8_BENCHMARK.md) · [Contributing](docs/CONTRIBUTING.md)
