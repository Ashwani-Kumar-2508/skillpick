# Security and reporting

Treat every upstream skill as untrusted. Search shows a tier for each match. The router never executes a skill script. Check the source, license, script contents and permissions before acting.

| Tier | What you receive |
| --- | --- |
| standard | Bundled files. Standard wins a tie with caution. |
| caution | Bundled files with **review before running scripts**. Examples include unpinned package runners, destructive commands, socket or scheduling patterns, incomplete supporting files and Semgrep findings. |
| link-only | Local metadata and embeddings. Loading a file contacts GitHub at the pinned commit. The response includes the license and source. A caution finding still shows the review warning. |
| pack:security-research | Defensive research, hidden by default. Each result carries the review warning. Unclear licenses also require link-only delivery. |
| excluded | Unavailable through search or loading, including forced IDs. |

## Optional defensive research

Run `skillpick pack enable security-research` to opt in on this account. Check with `skillpick pack status security-research` and turn it off with `skillpick pack disable security-research`. This controls discovery and loading. The local index contains the metadata. It is not an access control boundary for people with filesystem access. High-risk offensive workflows remain outside the pack.

## Files and licenses

A missing skill license inherits the repository license. Unverified, conflicting, unknown or non-allow-listed terms prevent bundling. Check upstream terms before using any material. Search works offline. Explicit loads, resource requests and individual file reads for linked entries require GitHub access. The client requests only listed paths, omits credentials, refuses redirects and checks the recorded byte length and SHA-256 before returning content. A changed or unavailable file fails closed. Linked files cannot be exported in a bundle.

## Developer tool isolation

Downloaded repositories are untrusted data. The pipeline stores them outside the project by default and rejects in-tree clone paths. It disables Git hooks, filesystem monitors and inherited global and system Git configuration for ingestion. Project commands restrict Vitest discovery and coverage, TypeScript, ESLint, Prettier, Git tracking, Semgrep and pnpm workspaces. The entire `catalog/.work` directory is ignored, including eval outputs. The exporter copies [the tracked instructions](ANTIGRAVITY.md) into the local handoff.

Run `pnpm scan:source` for the repository scan. Only the pipeline's separate static inspection targets upstream content with Semgrep and Gitleaks. No upstream test or installation command is needed. Ignore files control normal discovery. They cannot protect against deliberately overriding ignores, importing untrusted files or running commands directly in an external checkout.

### Defanged fixture decisions

| Caution fixture | What the marker contains |
| --- | --- |
| unpinned | An unversioned package runner with no remote download piped to a shell |
| socket | A placeholder address |
| encoded | An encoding keyword with no payload |
| credentials | A path reference to ~/.ssh with no key, read or transfer |
| persistence | A cron keyword with no installation or modification |
| destructive | A defanged removal command |

The remaining seven fixtures are excluded. Their keys are `fetch`, `shell`, `evaluation`, `unicode`, `injection`, `offensive` and `secret`. The six caution samples contain no injection, credential theft, secret, fetch-and-run, reverse shell, external persistence or concealed Unicode. These decisions describe the fixture contents only.

## Build checks

Use a low-privilege account. Keep credentials outside source trees. Run both Semgrep and Gitleaks. Scanner errors stop the build. Gitleaks findings, secret markers, instruction injection, credential theft or exfiltration, remote fetch-and-execute, reverse shells, external persistence and concealed instructions are rejection signals. Static rules can miss threats and can flag benign examples. They cannot confirm intent. Review the line references in `catalog/build/EXCLUSIONS_SAMPLE.md`. Sensitive text stays redacted.

Invalid required metadata, unsafe entry points, size limits, restricted subject matter, maintainer overrides and exact file duplicates are separate eligibility decisions. They do not indicate malware. Safe internal links are flattened. Broken, external or unreadable auxiliary files can be omitted with a warning. Plain international text and emoji are supported.

Protect the local installation, ledger and backups under `~/.skillpick`. Never automatically approve retrieved instructions. Report vulnerabilities privately via GitHub private vulnerability reporting if enabled. Omit keys, private code and complete config files.

## Preview verification

The tag workflow signs and verifies the manifest with Cosign before packing the preview CLI. The published preview pins the SHA-256 digests of the exact verified manifest and signature in the npm package. The installer checks both pins, the source revision and all listed file hashes. This trusts the installed npm package. The preview fetches the model files separately from pinned upstream revisions, checking sizes and SHA-256. Source builds without the preview pins require local Cosign and cached trust data. The preview has its own GitHub prerelease and npm tag. Stable release benchmark requirements still apply.
