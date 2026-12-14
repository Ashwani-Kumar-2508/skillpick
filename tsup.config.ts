import { defineConfig } from "tsup";
export default defineConfig({
  noExternal: [
    /^@modelcontextprotocol\/sdk/,
    /^gpt-tokenizer$/,
    /^yaml$/,
    /^zod/,
    /^minisearch$/,
    /^proper-lockfile$/,
  ],
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';const require=__createRequire(import.meta.url);",
  },
  entry: {
    "index-worker": "packages/core/src/index-worker.ts",
    cli: "packages/cli/src/entry.ts",
    server: "packages/server/src/server.ts",
  },
});
