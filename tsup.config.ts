import { defineConfig } from "tsup";
export default defineConfig({
  noExternal: [
    /^@modelcontextprotocol\/sdk/,
    /^yaml$/,
    /^zod/,
    /^minisearch$/,
    /^proper-lockfile$/,
  ],
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';const require=__createRequire(import.meta.url);",
  },
  entry: {
    cli: "packages/cli/src/entry.ts",
    server: "packages/server/src/server.ts",
  },
});
