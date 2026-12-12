# Verification and operator decisions

## Requested tools

The catalog has 80 unique IDs. The 19 restored entries are defined in [priority-tools.yaml](../catalog/priority-tools.yaml). [Tool sources](tool-sources.json) records the upstream repositories and latest observed commit dates. These are suggestions only. A local CLI can be free while its online services have separate terms. No paid service is required for routing.

| Requested item | Result and evidence |
| --- | --- |
| Ralph Loop | Restored. [Plugin directory](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/ralph-loop) and marketplace ID verified. Only for an existing authorized host. |
| CodeRabbit | Excluded. [CLI](https://docs.coderabbit.ai/cli/overview) exists. No public maintenance commit for the CLI itself verified. Supply the vendor's public repository URL and a commit within six months, or explicitly change the maintenance rule to accept vendor releases. Verify free allowances before adding. |
| Mobbin | Excluded. [Official server](https://github.com/mobbin/mobbin-mcp-server) is active. Provide an official pricing or plan statement explicitly allowing MCP calls without a paid subscription. Do not share login details. |
| Conductor | Restored as the [Gemini extension](https://github.com/gemini-cli-extensions/conductor). |
| EGM | Restored as Google's [Elephant Goldfish Model](https://github.com/google/elephant-goldfish-model). Supports Antigravity and Claude Code. |
| Git | Restored. [Git COPYING](https://github.com/git/git/blob/master/COPYING) identifies GPL v2. |
| Filesystem | Restored. [Server](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem) has mixed MIT and Apache licensing. Choose a dedicated directory before configuring it. |
| Brave Search | Excluded. [Brave pricing](https://api-dashboard.search.brave.com/documentation/pricing) uses monthly credits on a metered plan. Only add it if Brave offers a standalone free plan with no paid API exposure. |
| Supabase | Restored. [Official CLI](https://github.com/supabase/cli) provides project-local npm installation. |
| Postgres | Restored as psql. [PostgreSQL license](https://www.postgresql.org/about/licence/). |
| AWS | Restored for local CLI usage. [License](https://github.com/aws/aws-cli/blob/develop/LICENSE.txt). Do not invoke billable services. |
| Terraform | Restored for local operations. [BUSL](https://github.com/hashicorp/terraform/blob/main/LICENSE) restricts some commercial uses. |
| Figma | Restored. [Remote server](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/) and [limits](https://developers.figma.com/docs/figma-mcp-server/plans-access-and-permissions/). Maintenance proxy is the vendor guide, not private server code. |
| Datadog | Restored for local CLI usage. [Datadog CI](https://github.com/DataDog/datadog-ci). Hosted access needs a key and may be billable. |
| PostHog | Restored as [hog](https://github.com/PostHog/hog), the [current CLI](https://posthog.com/docs/cli/migrating). |
| Linear | Restored with the [read-only MCP endpoint](https://linear.app/docs/mcp). Maintenance proxy is the public SDK. |
| Jira | Restored using [Atlassian MCP v2](https://github.com/atlassian/atlassian-mcp-server). |
| Slack | Restored via [official CLI downloads](https://github.com/slackapi/slack-cli). Check workspace access first. |
| Stripe | Restored for test mode via [Stripe CLI](https://github.com/stripe/stripe-cli). |
| Snyk | Restored. [CLI license](https://github.com/snyk/cli/blob/master/LICENSE) and npm binary verified. Check upload permissions before using online analysis. |
| Hugging Face | Restored as [hf](https://huggingface.co/docs/huggingface_hub/guides/cli). |
| Google Drive | Restored through [Google Workspace CLI](https://github.com/googleworkspace/cli) with OAuth. |

Package and metadata checks cannot prove successful installation or account permissions. For an intended tool, inspect its card with `skillpick tools "<name>" --json`, confirm the OS and account requirements, and only after deciding to install it run the displayed verification command. If a card reports an unsupported OS, check the upstream installation guide. PATH detection proves only the executable name exists. Host integrations require manual inspection. Treat hosted integrations as separate services that can receive data when invoked.

## Other verification gaps

| Area | Work completed or remaining operator action |
| --- | --- |
| Sources | Updated redirects to shadcn-ui/ui and K-Dense-AI/scientific-agent-skills. The old antigravity-awesome-skills URL points to the existing agentic-awesome-skills pin. Added non-fork pins for Diagram Design, Security Audit, I Have ADHD, Ponytail and Archify. For Unslop specify the canonical repository, since multiple projects match, including heydamir/unslop and theclaymethod/unslop. No skill body was fetched as part of this verification. |
| Provenance | GitHub owner ID, archive status, exact repository and license checks are enforced. Before adding new pins confirm original owner and spelling. Check any nonstandard nested licenses and attribution before redistribution. Unknown licenses remain excluded. No skills.sh data was used. |
| Supply and ranking | Run the operator pipeline, inspect REPORT.md and add approved pins for shortages. Supply externally authored benchmark records and the finish prompt for M8. Keep the routing threshold provisional. |
| Agent compatibility | All seven adapters run against temporary homes. On a machine with the intended agent, after a signed release run install with --dry-run, then install only the selected ID and restart. Check tools/list, skills/list, skills/get and resources/read in a compatible client. Host-specific slash commands and optional Claude hooks are not registered. Claude configuration uses the reversible file editor. No current live agent configs were changed. |
| Backup and repair | Missing owned skill and config files can be recreated by doctor --fix. Conflicting edits still stop automated repair. Preserve ~/.skillpick/installed.json and backups, compare with the current file before manual restoration. Native copies require text files. To avoid alias collisions check both names before installing globally, or use node dist/cli.js in a checkout. |
| Security tools | Both real scanner CLIs passed isolated clean and rejection controls. The preflight checks availability before any clone. See RUN_PIPELINE.md for temporary PATH setup. Source scanners are heuristics. |
| Models | Pinned small encoder weights passed native and WASM smoke tests without network inference. Run scripts/model-check.ps1 to reproduce. Conversions lack independent license tags. Before redistribution verify each conversion's licensing and retain upstream notices. Do not distribute if unclear. |
| Runtime | Synthetic tests cover ENOSPC, interrupted update, lock contention, model quarantine and corrupt indexes. Run `node scripts/acceptance.mjs <isolated-install-root>` on target hardware with the signed package, supplied benchmarks and real hybrid build for the remaining measurements. |
| Release | No publication authorized. Supply a draft input archive after M8, configure npm trusted publishing and GitHub release protections, and test cosign with cached trust roots on an offline machine. Follow CONTRIBUTING.md. The installer compares build revision with the signed manifest. Only current and previous verified versions are retained. |
| CI data | The weekly workflow proposes upstream pins only. Before merging, regenerate affected data locally and attach the new report. To enable automated production benchmark and incremental evaluation jobs, first supply a trusted baseline catalog, checkpoints and held-out data and authorize their use in CI. These jobs cannot be verified against an absent baseline. |
| Telemetry | Optional. Leave disabled unless deploying. For self-hosting create D1 on Workers Free, apply schema.sql, bind DB, disable request logging, define retention and set SKILLPICK_TELEMETRY_URL to the HTTPS endpoint. No accounts or deployments required for core operation. |
