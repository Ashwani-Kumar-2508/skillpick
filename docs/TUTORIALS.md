# Find and load coding agent skills locally

These are condensed recaps from Windows with Node 22.24 and the published 1.0.0-preview.3 hybrid engine. Each example has a text equivalent. Results can vary by project and catalog. Use a clean folder for comparison.

```sh
npm install -g @piyush01singh/skillpick@latest
skillpick update
skillpick doctor
```

## Split a website task into three guides

```sh
skillpick search "Make a website with Stripe payments and deploy it to Vercel"
```

<details>
<summary>Show animated recap · collapse to hide</summary>

![The website request returns frontend-design, stripe-integration and vercel-deploy](assets/skillpick.gif)

</details>

The first and third matches were link only. The second offered a local Stripe guide. The deployment result included a script warning. Check the source and permissions before acting. No deployment occurs during search. Try each goal separately if a tool is missing.

## Inspect a GitHub Actions guide

```sh
skillpick search "Create a GitHub Actions workflow for CI and CD"
skillpick use wshobson/agents/github-actions-templates
```

<details>
<summary>Show animated recap · collapse to hide</summary>

![The local server finds two results and loads GitHub Actions Templates by ID](assets/demos/actions.gif)

</details>

The first match was github-actions-templates. The second was ci-cd-pipeline-builder. With an MCP client, call `find_skills` using the task above and pass the selected result's exact ID to `load_skill`. Review any example workflow for excessive permissions, unsafe event triggers and missing version pins.

## Check a site's accessibility with Codex

<details>
<summary>Show animated recap · collapse to hide</summary>

![An isolated Codex server configuration exposes five tools, loads accessibility-compliance and supports a site review](assets/demos/accessibility.gif)

</details>

This recap uses an MCP SDK client with the server command from an isolated Codex configuration. The page tests were separate browser checks. The recap does not depict a recorded assistant chat.

1. Preview `skillpick install --agent codex --dry-run`. Remove the final flag to connect, then restart Codex. For Claude Code use `claude-code`, or for Cursor use `cursor`. See [assistant paths and settings](AGENTS.md).
2. Ask the connected assistant to find a skill for “Improve website accessibility” and explain its choice before loading it. The first ID in this run was `wshobson/agents/accessibility-compliance`.
3. Inspect the guide, then check focus order, accessible names and text wrapping. On the example site, four Edge viewport widths from 320 through 1440 pixels fit the page. An automated axe scan found no violations in the tested view. Keyboard, zoom and screen reader checks still matter.
4. Disconnect with `skillpick uninstall --agent codex --keep-data` if desired.

For manual setup, configure the MCP client to launch the command `skillpick` with the argument `serve` over stdio under the same user as update. The client must start the process to own its streams. See [troubleshooting](TROUBLESHOOTING.md).
