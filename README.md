# Skillpick

[![npm version](https://img.shields.io/npm/v/%40piyush01singh%2Fskillpick)](https://www.npmjs.com/package/@piyush01singh/skillpick)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/Piyush01singh/skillpick/blob/main/LICENSE)
[![npm weekly downloads](https://img.shields.io/npm/dw/%40piyush01singh%2Fskillpick)](https://www.npmjs.com/package/@piyush01singh/skillpick)
[![MCP Registry](https://img.shields.io/badge/MCP_Registry-Skillpick-286b57)](https://registry.modelcontextprotocol.io/v0.1/servers?search=skillpick)
[![Skillpick on Glama](https://glama.ai/mcp/servers/Piyush01singh/skillpick/badges/score.svg)](https://glama.ai/mcp/servers/Piyush01singh/skillpick)

**Describe a coding task and find up to three relevant guides from a catalog of 1,200 agent skills.** Search locally from the command line or connect the MCP server to Claude Code, Codex, Cursor, GitHub Copilot CLI, Gemini CLI, OpenCode or Antigravity.

![Skillpick ranks frontend-design, stripe-integration and vercel-deploy for a website with Stripe payments deployed to Vercel](https://raw.githubusercontent.com/Piyush01singh/skillpick/main/docs/assets/skillpick.gif)

A skill is a set of instructions for a specific job. The animation summarizes a real search. After [installing Skillpick](#1-install-skillpick), try it yourself to see the full JSON results.

```sh
skillpick search "Make a website with Stripe payments and deploy it to Vercel"
```

## Why use it?

- **Skip the manual search.** Describe the job without knowing a skill name. Skillpick suggests up to three matches and explains why they fit.
- **Keep the conversation focused.** Your assistant can load just the guide it needs. You can review the choice before it starts work.
- **Search locally.** Skillpick runs on your computer without an API key. Your coding assistant still uses its own account and privacy settings.

## 1. Install Skillpick

**Skillpick is in public preview.** Use `@latest` to get the current [npm release](https://www.npmjs.com/package/@piyush01singh/skillpick). Version `1.0.0-preview.3` adds MCP Registry support and keeps the multi-step search introduced in preview.2. Check your installed version before trying the example below.

You need [Node.js](https://nodejs.org/) 20 or newer and npm. Open PowerShell or a terminal and run:

```sh
npm install -g @piyush01singh/skillpick@latest
skillpick --version
skillpick update
skillpick doctor
```

**First run** · Budget about 31 MB for the preview.3 catalog and 59 MB for model downloads, plus the CLI and disk space for unpacking. Search works without an assistant. For a temporary trial with Node 20+, run these commands from the same account:

```sh
npx -y @piyush01singh/skillpick@latest update
npx -y @piyush01singh/skillpick@latest search "Test a login form with Playwright"
```

This leaves the catalog in your profile. Use the global installation for assistant connections so their server path stays available when npm clears its cache.

The npm command installs the CLI. `skillpick update` downloads the matching [signed catalog](https://github.com/Piyush01singh/skillpick/releases) from GitHub and two search models from Hugging Face. After a full download, `skillpick doctor` should report `"skills": 1200` and `"models": true`. An empty `agents` list is normal before connecting an assistant.

**Try a search right away.** This works even without a coding assistant.

```sh
skillpick search "Create a GitHub Actions workflow for CI and CD"
```

In our preview test, the first result was `github-actions-templates`. Try replacing the text in quotes with your own task.

## 2. Connect your coding assistant

Run the command for the app you use in your **terminal**, then **restart the app**.

| Assistant          | Install command                         |
| ------------------ | --------------------------------------- |
| Antigravity        | `skillpick install --agent antigravity` |
| Claude Code        | `skillpick install --agent claude-code` |
| Codex              | `skillpick install --agent codex`       |
| Cursor             | `skillpick install --agent cursor`      |
| GitHub Copilot CLI | `skillpick install --agent copilot`     |
| Gemini CLI         | `skillpick install --agent gemini-cli`  |
| OpenCode           | `skillpick install --agent opencode`    |

The installer adds Skillpick's tools and a small set of guides to your assistant's user settings. To see what would change first, add `--dry-run` to the command.

## 3. See which skill your assistant picks

Open a new chat in your assistant and paste this prompt.

> Use Skillpick to find a guide for running tests on every pull request. Show me the top matches, tell me which one you would use and why, then wait. Don't edit any files.

If the choice looks good, try this follow-up.

> Load that skill and use it to write a plan for my project. Show me the plan before making changes.

If your app shows tool calls, look for `find_skills` to see the search and `load_skill` to see which guide it opened. Some assistants call Skillpick automatically. If yours doesn't, start your request with **“Use Skillpick to…”**

### Other MCP clients and the Skills CLI

After running `skillpick update`, configure a local stdio server with command `skillpick` and argument `serve`. The server uses the catalog in your user profile. Clients that launch the npm package directly can run `npx -y @piyush01singh/skillpick@latest serve` after setup.

To inspect the optional router instructions with the [Skills CLI](https://skills.sh/docs), run `npx skills add Piyush01singh/skillpick --list`. The router requires Skillpick's MCP tools. The assistant installer above sets up both.

If you already configured the MCP server manually, use `npx skills add Piyush01singh/skillpick --skill skillpick-router` to add just the instructions. Skip this if you used the assistant installer. [Inspection and directory verification](https://github.com/Piyush01singh/skillpick/blob/main/docs/DISTRIBUTION.md).

## Upgrade an existing installation

Compare the registry version with your installed version.

```sh
npm view @piyush01singh/skillpick dist-tags
skillpick --version
```

To upgrade the CLI, repeat the npm install command above. Run `skillpick update` to refresh the catalog and models for that CLI version. Then repeat your assistant's install command and restart it.

## Help and removal

- **No tools in your assistant?** Run `skillpick doctor`, restart the app and check its MCP tools. MCP is how the app connects to Skillpick. See [setup for each assistant](https://github.com/Piyush01singh/skillpick/blob/main/docs/AGENTS.md).
- **Models didn't download?** Keyword search still works. Run `skillpick update` to retry. Some guides also need a connection to GitHub when first opened.
- **No matching skill?** Try adding the language, framework or outcome you need. Skillpick can return no match. It never runs a guide's scripts or installs suggested tools.

To disconnect Antigravity and keep your downloads, run `skillpick uninstall --agent antigravity --keep-data`. For another app, use its ID from the table. Disconnect all apps before removing the CLI with `npm uninstall -g @piyush01singh/skillpick`.

## About the public preview

The catalog contains **1,200 skills**, including 36 research entries hidden by default. Search can miss useful guides. For a task with several goals, try asking about each goal separately. Review each suggestion before you load it.

## Find skills for a multi-step task

With `1.0.0-preview.2` and Bash available, try a request that includes design, payments and deployment.

```sh
skillpick search "Make a website with Stripe payments and deploy it to Vercel"
```

The expected guides are `frontend-design`, `stripe-integration` and `vercel-deploy`. The older `1.0.0-preview.1` can return just a deployment guide. If you still have that version, follow the upgrade steps above.

The [evaluation report](https://github.com/Piyush01singh/skillpick/blob/main/docs/PRODUCTION_READINESS.md) covers the source build. In a test of 999 model-written requests, the expected skill appeared in the top three for 85.39% of requests. Website and multi-step tasks had lower scores. These results apply to the tested prompts and build.

If Skillpick helped you, give the repo a ⭐ **Star**. To hear about new versions, choose **Watch → Custom → Releases → Apply** on GitHub.

<details>
<summary>Developers · Try the three-skill demo from source</summary>

With Git and [pnpm](https://pnpm.io/installation) 10, you can try three sample guides without downloading the full catalog or changing your agent settings.

```sh
git clone https://github.com/Piyush01singh/skillpick.git
cd skillpick
pnpm install --frozen-lockfile
pnpm demo "Test a login form with Playwright"
```

</details>

<details>
<summary>Already have the local catalog and models?</summary>

Run these commands from the repository root.

```sh
pnpm build
pnpm exec tsx scripts/release.ts check
pnpm check:profiles
pnpm check:routing
pnpm benchmark:routing
pnpm benchmark:breadth
pnpm benchmark:agents
pnpm exec tsx scripts/try-catalog.ts "Create a GitHub Actions workflow for CI and CD"
```

The release check verifies local file hashes and counts. `pnpm check:routing` runs the built MCP server for all seven agent configurations and compares the top choices against expected guides. It also checks keyword search, sessions without Bash and unrelated requests. These regression tests use a temporary home and leave your agent settings alone. They complement the independent accuracy benchmark.

</details>

[Privacy](https://github.com/Piyush01singh/skillpick/blob/main/docs/PRIVACY.md) · [Security](https://github.com/Piyush01singh/skillpick/blob/main/docs/SECURITY.md) · [Benchmarks](https://github.com/Piyush01singh/skillpick/blob/main/docs/M8_BENCHMARK.md) · [Contributing](https://github.com/Piyush01singh/skillpick/blob/main/docs/CONTRIBUTING.md)
