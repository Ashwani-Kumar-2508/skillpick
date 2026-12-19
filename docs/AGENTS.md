# Local agent setup

See the [guided examples](TUTORIALS.md) for CLI and MCP searches and [troubleshooting](TROUBLESHOOTING.md) for installation checks.

Select one or more IDs with `skillpick install --agent codex cursor`. Omitting the option selects detected agents. Explicit selection can create a missing configuration. The user scope is supported. Paths below are relative to the operating system home, including the Linux home when running under WSL.

| ID | Skills directory | MCP configuration |
| --- | --- | --- |
| claude-code | .claude/skills | .claude.json |
| codex | .agents/skills | .codex/config.toml |
| antigravity | .gemini/config/skills | .gemini/config/mcp_config.json |
| gemini-cli | .gemini/skills | .gemini/settings.json |
| opencode | .config/opencode/skills | .config/opencode/opencode.json or existing jsonc |
| cursor | .cursor/skills | .cursor/mcp.json |
| copilot | .copilot/skills | .copilot/mcp-config.json |

The installer copies the router and selected native skills. It rejects conflicting files and saves originals under ~/.skillpick before changing them. Paths to Node and the server are absolute. Restart the agent and inspect its MCP tools. Run `skillpick doctor --fix` after moving Node. Inspect legacy Antigravity directories if warned. No hooks are installed.

Use `skillpick init` inside the project, then `skillpick pin <id>`, `skillpick off <id>`, `skillpick unpin <id>` and `skillpick list`. The lock belongs in version control. The MCP working directory determines which project is used. `skillpick use <id>` reads one skill. Use `skillpick export <id> --format zip` for its full mirror. Slash phrases in the router are instructions to the host agent. Host support varies.

For updates run `skillpick update --check`, then `skillpick update`. Restart the server to reload the catalog. Re-run install to refresh native copies. `skillpick rollback` switches to the previous data version. `skillpick uninstall --agent cursor` removes the owned files. Use --keep-data to retain downloaded catalogs. Locally edited skill files and config backups may remain.
