# Skillpick

**Describe a coding task. Skillpick finds a guide your AI coding assistant can use.**

A skill is a short guide for a specific job. Say you want tests to run on every pull request. Instead of searching through folders or remembering a skill name, ask in plain English. Skillpick can suggest a GitHub Actions guide and explain why it fits.

> [!TIP]
> **Found Skillpick useful?** Give this repo a ⭐ **Star** to help others find it.
> For release notifications, choose **Watch → Custom → Releases → Apply** at the top of this page.

## Install the public preview

You need [Node.js](https://nodejs.org/) 20 or newer and npm. Run these commands in a terminal.

```sh
npm install -g @piyush01singh/skillpick@preview
skillpick update
skillpick search "Create a GitHub Actions workflow for CI and CD"
```

The first command installs the CLI. The second downloads the matching [signed preview catalog](https://github.com/Piyush01singh/skillpick/releases/tag/v1.0.0-preview.1) from GitHub and two local search models from Hugging Face. No API key is required. If the models cannot download, you can still search by keyword. Run `skillpick update` to retry.

Try `skillpick doctor` to check your setup. The preview includes 1,200 skills, with 36 research entries hidden by default. Search can miss relevant guides. [Early results](https://github.com/Piyush01singh/skillpick/blob/main/docs/M8_BENCHMARK.md) use existing evaluation prompts. Independent accuracy testing is pending.

## Use it with a coding assistant

For Codex, preview the changes first. Run the second command to apply them, then restart Codex.

```sh
skillpick install --agent codex --dry-run
skillpick install --agent codex
```

For another assistant, replace `codex` with `claude-code`, `cursor`, `copilot`, `gemini-cli`, `opencode`, or `antigravity`. See [agent setup](https://github.com/Piyush01singh/skillpick/blob/main/docs/AGENTS.md).

Ask your assistant to “Use Skillpick to find a guide for writing an incident postmortem.” You can also search directly with `skillpick search "Write an incident postmortem" --json`.

To remove the Codex integration and keep the catalog, run `skillpick uninstall --agent codex --keep-data`. Remove any other integrations before uninstalling the CLI with `npm uninstall -g @piyush01singh/skillpick`.

## Why use Skillpick?

- **Save time.** Ask for the job you want done. Skillpick suggests up to three guides and explains each match.
- **Keep your prompt local.** Search runs on your computer. Some guides download from GitHub when you open them.
- **Stay in control.** Skillpick can return no match. It never runs a guide’s scripts or installs suggested tools.

## Try the demo without installing globally

With Git and [pnpm](https://pnpm.io/installation) 10, you can try three sample guides without downloading the full catalog or changing your agent settings.

```sh
git clone https://github.com/Piyush01singh/skillpick.git
cd skillpick
pnpm install --frozen-lockfile
pnpm demo "Test a login form with Playwright"
```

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

[Privacy](https://github.com/Piyush01singh/skillpick/blob/main/docs/PRIVACY.md) · [Security](https://github.com/Piyush01singh/skillpick/blob/main/docs/SECURITY.md) · [Benchmarks](https://github.com/Piyush01singh/skillpick/blob/main/docs/M8_BENCHMARK.md) · [Contributing](https://github.com/Piyush01singh/skillpick/blob/main/docs/CONTRIBUTING.md)
