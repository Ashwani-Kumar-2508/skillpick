# Verification log
Node 22.16.0, pnpm 10.28.0 via packageManager. Dependency names resolved by pnpm, see lockfile. Git remote initially empty.
[Skill specification](https://agentskills.io/specification) frontmatter and size rules. [MCP Skills](https://modelcontextprotocol.io/extensions/skills) capability, manifests and cache fields.
Hugging Face model API confirms model_quantized.onnx in [embedding](https://huggingface.co/Xenova/bge-small-en-v1.5) and [ranking](https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2) conversions. Neither conversion declares a license tag. Upstream [BGE](https://huggingface.co/BAAI/bge-small-en-v1.5) MIT and [MiniLM](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2) Apache-2.0. Text builds of Transformers.js 3.8.1 loaded with both ONNX imports.
 
## Adapter sources
User defaults relative to home, confirmed against vendor references where available.
- [Codex](https://developers.openai.com/codex/skills/) .agents/skills and [MCP](https://developers.openai.com/codex/mcp/) .codex/config.toml.
- [Copilot CLI](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference) .copilot/skills and .copilot/mcp-config.json.
- [OpenCode](https://opencode.ai/docs/skills) .config/opencode/skills and [MCP](https://opencode.ai/docs/mcp-servers/) opencode.json or jsonc under the same config folder.
- [Cursor](https://cursor.com/docs/skills) .cursor/skills and [MCP](https://cursor.com/guides/coding-agent-mcp) .cursor/mcp.json.
- [Claude Code](https://code.claude.com/docs/en/settings) .claude.json and [skills](https://code.claude.com/docs/en/skills) .claude/skills.
- [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) .gemini/settings.json and [skills](https://geminicli.com/docs/cli/skills/) .gemini/skills.
- [Antigravity](https://antigravity.google/docs/cli/mcp/) .gemini/config/mcp_config.json and .agents/mcp_config.json. [Discovery](https://antigravity.google/docs/customization-discovery/) documents legacy CLI directories. Shared .gemini/config/skills default follows the build brief.

## Pipeline
D:\Qwen\models\Qwen3-4B-heretic-Q4_K_M.gguf reported GGUF general.architecture qwen3. No Ollama on PATH. D:\Qwen\llama\llama-server.exe supported --reasoning off and parallel slots. scripts/smoke.mjs returned a validated JSON boolean from loopback port 18089 in 4582 ms, 3.98 generated tokens/s. Original model untouched. Test server stopped. Semgrep 1.188.0 available. [Gitleaks](https://github.com/gitleaks/gitleaks) unavailable locally.

scripts/pins.mjs queried GitHub repository metadata and HEAD via gh. 30 pins. No skills.sh scraping. Tool sources in tool-sources.json use GitHub HEAD dates and npm bin and repository fields or Homebrew formula availability. [RTK](https://github.com/rtk-ai/rtk) Apache-2.0, gain dashboard, brew and official script verified. Other setup flags follow the brief. Tool startup and installation not exercised.
Cloudflare documents [D1 on Workers Free](https://developers.cloudflare.com/d1/platform/pricing/) and [prepared statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/). No deployment made.

[Sigstore blob signing](https://docs.sigstore.dev/cosign/signing/signing_with_blobs/) supports detached bundles. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) documents OIDC and provenance requirements. These were documentation checks only. The installed Transformers.js package declares Apache-2.0. Bundled JavaScript dependency license texts are copied into dist/THIRD-PARTY-NOTICES.

## Follow-up evidence
GitHub API metadata, license files and HEAD dates were checked for newly selected projects. See [the per-item register](VERIFICATION_GAPS.md) and [pin records](../catalog/sources.yaml). The [Gitleaks 8.30.1 release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) Windows x64 ZIP matched d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e. Both real scanner controls passed. scripts/model-check.ps1 records the Hugging Face revisions and LFS SHA-256 values. scripts/model-check.ts forced each runtime separately and checked normalized 384-dimensional output and a finite rank score with fetch disabled.

## Production preflight verification, 2026-12-13

The source loader uses the [GitHub commits API](https://docs.github.com/en/rest/commits/commits#get-a-commit) with the SHA media type. GitHub HEAD and git ls-remote agreed on the 64-digit object ID for Masriyan/Claude-Code-CyberSecurity-Skill. GitHub rejected the truncated value with 422. Its license status was NOASSERTION, so the source was excluded. The model cache uses [revision-specific Hugging Face downloads](https://huggingface.co/docs/huggingface_hub/en/guides/download). All eight downloaded files matched the pinned SHA-256 digests, and offline inference succeeded on both model roles. The second models command used the verified cache.
