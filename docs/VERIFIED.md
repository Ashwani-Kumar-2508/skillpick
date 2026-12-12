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
