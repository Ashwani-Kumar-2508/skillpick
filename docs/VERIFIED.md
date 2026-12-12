# Verification log
Node 22.16.0, pnpm 10.28.0 via packageManager. Dependency names resolved by pnpm, see lockfile. Git remote initially empty.
[Skill specification](https://agentskills.io/specification) frontmatter and size rules. [MCP Skills](https://modelcontextprotocol.io/extensions/skills) capability, manifests and cache fields.
Hugging Face model API confirms model_quantized.onnx in [embedding](https://huggingface.co/Xenova/bge-small-en-v1.5) and [ranking](https://huggingface.co/Xenova/ms-marco-MiniLM-L-6-v2) conversions. Neither conversion declares a license tag. Upstream [BGE](https://huggingface.co/BAAI/bge-small-en-v1.5) MIT and [MiniLM](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2) Apache-2.0. Text builds of Transformers.js 3.8.1 loaded with both ONNX imports.
