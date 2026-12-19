# Troubleshooting a local installation

| Symptom | Check and recovery |
| --- | --- |
| Command missing | Verify Node 20+ with `node -v`. Check `npm prefix -g` and your shell PATH, then reopen the terminal. Use `Get-Command skillpick` in PowerShell or `command -v skillpick` on Unix. |
| Missing current catalog | Run `skillpick update` and then `skillpick doctor` as the same account your assistant uses. Installing the npm CLI alone does not fetch data. |
| GitHub update failed | Check access to GitHub release assets, free disk space and the tag matching `skillpick --version`. Retry update when connected. A signed offline bundle must match your CLI version. |
| Verification failed | Stop. Keep your working version. Confirm the npm tag and release match. Never edit the manifest, replace pins or bypass verification. Source builds require additional release tooling. |
| Models unavailable | Keyword search remains available. Check Hugging Face connectivity and retry update. An offline search can still return a link-only skill. |
| No match | Include the language, framework and desired outcome. Separate unrelated goals. Run `skillpick list` in the MCP server’s working directory to check that project’s blocked skills. |
| Tools missing | Check `skillpick doctor` under the account your assistant uses. For Codex, run `skillpick install --agent codex --dry-run`. If it reports `needsCatalog: true`, run `skillpick update` and repeat the dry run. Review the proposed changes before registering with `skillpick install --agent codex`. Substitute the correct [assistant ID](AGENTS.md) for other apps. Restart the client and inspect its MCP tool list. Run `skillpick doctor --fix` only if you intend to repair registered integrations. |
| Upgrade problem | `skillpick rollback` restores the previous catalog when retained. Install the corresponding published CLI version separately if needed. Restart clients. |

For help, [open an issue](https://github.com/Piyush01singh/skillpick/issues) with OS, Node and CLI versions, engine, a minimal public example, expected behavior and the first redacted error. Omit private code, credentials, personal paths and raw configuration.
