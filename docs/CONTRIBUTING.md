# Contributing

Use Node 20, 22 or 24. Install with pnpm install --frozen-lockfile. Run pnpm lint, pnpm typecheck, pnpm test, pnpm coverage, pnpm exec tsx scripts/performance.ts and node scripts/measure.mjs. Keep fixtures nonfunctional. Never run the production pipeline in a test. Check git status for accidentally staged data.

Benchmarks use one JSON object per line. Golden records require task, id and family. Negatives require task. The command pnpm benchmark requires catalog/build/catalog.json and both populated datasets. Hold out evaluation examples before tuning the threshold. See [M8 benchmarking](M8_BENCHMARK.md) for profile flags and the separate evaluation diagnostic. Keep raw tasks, local traces and generated indexes out of Git.

The weekly job proposes metadata changes in a PR. Review owner IDs and licenses, inspect the report, and use the operator workflow for affected catalog evaluations. Do not merge incomplete or unverified additions.

## Release preparation

After operator approval, supply a draft GitHub release with a catalog-input.zip containing the contents of catalog/build at the archive root. Configure npm trusted publishing for the release.yml workflow and protect the release environment. Confirm licenses, all core IDs, model provenance, benchmarks, attribution and platform tests. A matching version tag triggers the release workflow. It validates the input and git revision, signs the manifest, builds bundles and publishes. Do not tag a dry run. Use npm pack --dry-run locally. Signing, publishing and release uploads are separate from local tests.
