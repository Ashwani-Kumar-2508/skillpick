# Inspect the published preview

The root Dockerfile runs the npm preview, independent of the source checkout. Review the package pin on each release. The base image follows Node 22 security patches. Record its resolved digest for repeatable inspections.

```sh
docker build -t skillpick-inspect .
docker run --rm -i skillpick-inspect
```

Use the second command as an MCP client's stdio process. Keep stdin open without a TTY. Allow a cold start for the first download. The node user needs a writable /home/node and outbound HTTPS to GitHub release assets and Hugging Face. A fresh container starts clean. Reuse a dedicated volume mounted at /home/node/.skillpick only for the same preview. Never mount your personal profile.

Startup runs the package's verified update before serving. A failed catalog download stops startup. Unavailable models allow keyword search. Diagnostics go to stderr. No API key, network listener, assistant installation or model redistribution is needed. Check the catalog NOTICE and upstream model terms before considering any preloaded image.

## Maintainer checks

1. Verify the synchronized commit, MIT license and README in [Glama](https://glama.ai/mcp/servers/Piyush01singh/skillpick). Check the build log and confirm the free inspection environment permits those downloads, storage and startup time. If blocked, keep local installation instructions and report the constraint.
2. Review the root recipe under Admin → Dockerfile. Only run a free build. Inspect initialize and tools/list for find_skills, load_skill, read_skill_file, suggest_tools and skill_feedback. Call find_skills with a GitHub Actions task, then load_skill on a returned non-link-only ID. Confirm JSON-RPC only on stdout. Check [schema](https://glama.ai/mcp/servers/Piyush01singh/skillpick/schema) and the separate quality grade before following up on [the existing submission](https://github.com/punkpeye/awesome-mcp-servers/pull/23533).
3. For Skills CLI discovery run `npx skills add Piyush01singh/skillpick --list`. The router is a companion to the MCP server. The [directory](https://skills.sh/docs/faq) uses install telemetry. A list command or local assistant setup does not establish a public listing. Check the repository, skill page and audits independently. Report persistent listing issues through [Skills contact](https://skills.sh/contact). Do not repeat installs for ranking.
4. To roll back, restore the prior Glama configuration and remove the inspection container. Keep the npm and MCP release workflows independent.
