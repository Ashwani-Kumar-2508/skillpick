import { configDefaults, defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    exclude: [
      ...configDefaults.exclude,
      ...[
        "catalog/.work/**",
        "catalog/build/**",
        "catalog/build.tmp/**",
        "catalog/models/**",
        "**/.skillpick-pipeline/**",
        "**/repos/**",
        "**/pinned-repos/**",
        "**/clones/**",
        "**/.cache/**",
        "**/cache/**",
      ],
    ],
    testTimeout: 30000,
    coverage: {
      exclude: [
        "catalog/.work/**",
        "catalog/build/**",
        "catalog/build.tmp/**",
        "catalog/models/**",
        "**/.skillpick-pipeline/**",
        "**/repos/**",
        "**/pinned-repos/**",
        "**/clones/**",
        "**/.cache/**",
        "**/cache/**",
      ],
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
