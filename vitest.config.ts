import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30000,
    coverage: {
      include: ["packages/{core,cli,server}/src/**/*.ts"],
      thresholds: {
        lines: 85,
        ...Object.fromEntries(
          ["core", "cli", "server"].map((k) => [
            "packages/" + k + "/src/**/*.ts",
            { lines: 85 },
          ]),
        ),
      },
    },
  },
});
