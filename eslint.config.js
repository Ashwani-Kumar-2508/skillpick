import ts from "typescript-eslint";
export default [
  {
    ignores: [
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
      "dist/**",
      "coverage/**",
    ],
  },
  ...ts.configs.recommended,
  {
    files: ["**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
];
