# Contributing

For a first contribution, reproduce a [search example](TUTORIALS.md) in an isolated profile. Report the command, versions, observed result and expected result without personal paths. For fixes, add a focused regression test, preserve JSON and MCP contracts, and list any unavailable catalog checks in the PR. Keep demo recaps traceable to a release and include text alternatives.

Use Node 20, 22 or 24. Install with pnpm install --frozen-lockfile. Run pnpm lint, pnpm typecheck, pnpm test, pnpm coverage, pnpm exec tsx scripts/performance.ts and node scripts/measure.mjs. Keep fixtures nonfunctional. Never run the production pipeline in a test. Check git status for accidentally staged data.

Benchmarks use one JSON object per line. Golden records require task, id and family. Negatives require task. The command pnpm benchmark requires catalog/build/catalog.json and both populated datasets. Hold out evaluation examples before tuning the threshold. See [M8 benchmarking](M8_BENCHMARK.md) for profile flags and the separate evaluation diagnostic. Keep raw tasks, local traces and generated indexes out of Git.

The weekly job proposes metadata changes in a PR. Review owner IDs and licenses, inspect the report, and use the operator workflow for affected catalog evaluations. Do not merge incomplete or unverified additions.

## Release preparation

After operator approval, supply a draft GitHub release with a catalog-input.zip containing the contents of catalog/build at the archive root. Configure npm trusted publishing for the release.yml workflow and protect the release environment. Confirm licenses, all core IDs, model provenance, benchmarks, attribution and platform tests. A matching version tag triggers the release workflow. It validates the input and git revision, signs the manifest, builds bundles and publishes. Do not tag a dry run. Use npm pack --dry-run locally. Signing, publishing and release uploads are separate from local tests.

### Pre-publication checks

1. Run `pnpm audit`, `pnpm test`, `pnpm coverage`, `pnpm exec tsx scripts/release.ts check` and `pnpm exec tsx scripts/model-check.ts --catalog` from the operator checkout. The integrity check reads the existing manifest without altering it.
2. Run `node scripts/check-package.mjs --catalog`. It installs the local tarball in a temporary home, checks the dependency audit, loads both backends, and measures package size including the expanded host libraries. A temporary link to the existing build lets it measure a real CLI search without activating the catalog.
3. Supply independently authored labels and run `pnpm benchmark --budgets`. Keep the input data separate from tuning. Do not substitute skill evaluation prompts. Provide approved records privately as release environment secrets `GOLDEN_JSONL` and `NEGATIVES_JSONL`. They are only written into the CI checkout for benchmarking and are excluded from the package.
4. Run the **Verify signed candidate** action on main to sign and verify a test tarball without publishing. This identity is distinct from the tagged workflow authorized to sign production manifests. Never install a candidate as a signed catalog.
5. Confirm npm trust for the exact GitHub repository, `release.yml` and `release` environment with `npx npm@11 trust list @piyush01singh/skillpick`. Only the protected tag workflow may publish. Review the final commit and input archive before approving the environment.
