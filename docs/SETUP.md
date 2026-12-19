# Guided setup from a build containing the setup command

Check `skillpick --help` first. Published preview.3 uses `skillpick update`, `skillpick doctor` and `skillpick install --agent codex` instead.

- Run `skillpick setup` from a stable installation. Leave the assistant selection empty for search only. Confirm before writing. The CLI checks the catalog, reports model availability and runs a real example.
- Run `skillpick setup --yes --agent codex cursor` for explicit unattended configuration. Restart those applications. Without an explicit list unattended setup configures no assistants. Telemetry consent stays unchanged.
- Use `skillpick setup --light` or `skillpick update --light` to skip new preview model downloads. This keeps existing models. Without models you get keyword matching. Use a regular update to add them later.
- A temporary npm exec installation can prepare search data but setup, install and doctor --fix refuse to persist assistant paths inside the npx cache. Re-run setup from a stable installation after moving or upgrading it.
- Setup reuses the active catalog. For a new version use `skillpick update`. Check with `skillpick doctor`. The previous version, when available, can be restored with `skillpick rollback`.
- Network attempts time out after two minutes each. Transient errors allow up to three attempts per file. A failed integrity check stops that file. Fix the connection or version mismatch before retrying. Interrupted model downloads can be retried with update.
- Disconnect with `skillpick uninstall --agent codex cursor --keep-data`. Replace the IDs with the ones you chose. For existing local archives use `skillpick install --offline-bundle <path> --agent codex`.
