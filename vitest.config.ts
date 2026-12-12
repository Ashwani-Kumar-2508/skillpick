import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    testTimeout: 30000,
    coverage: {
      include: ["packages/{core,cli,server}/src/**/*.ts"],
      thresholds: { lines: 85 },
    },
  },
});
