import { defineConfig } from "tsup";
export default defineConfig({
  entry: {
    cli: "packages/cli/src/entry.ts",
    server: "packages/server/src/server.ts",
  },
});
