# Routing evaluation

## How to repeat the check

Use Node 20 or later, pnpm 10 and a local catalog with its two search models. No agent credentials are needed.

```sh
pnpm build
pnpm check:profiles
pnpm check:routing
pnpm benchmark:breadth
pnpm benchmark:agents
pnpm benchmark --public-check
pnpm benchmark:routing
pnpm benchmark:routing --stress
pnpm benchmark:routing --keyword
pnpm benchmark:routing --keyword --stress
```

The strict routing benchmark uses 150 positive tasks and 50 unrelated requests in [routing.jsonl](routing.jsonl). Each positive has one expected catalog ID. A reasonable alternative counts as a miss under this strict rule. The set covers 75 guide IDs in 74 families. It includes short requests, non-English examples, typos and tasks with several constraints. It was written separately from the catalog generation data and checked for exact overlap with the existing evaluation prompts. The aggregate results informed development, so keep the private release evaluation separate.

The stress run adds nine deterministic wording changes per task, including a typo, shortened wording and common conversational framing. The 1,800 variants measure sensitivity to phrasing. They share the 200 original labels. No benchmark file is read during catalog construction or user searches.

## Results with learned intent profiles

The catalog includes 1,200 guides. The default search can use 1,164 of them. The research pack stays opt-in. The profile audit found a matching intent vector, concepts, triggers and capabilities for all 1,200. It extracted explicit example text for 933 guides and exclusions for 218. It does not invent missing exclusions.

| Evaluation | First correct | In top three | Unrelated requests answered |
|---|---:|---:|---:|
| Strict public IDs before learned profiles | 124/150 | 127/150 | 1/50 |
| Strict public IDs with learned profiles | 137/150 | 141/150 | 0/50 |
| Keyword fallback on the same tasks | 109/150 | 109/150 | 0/50 |
| Hybrid wording variants | 1,212/1,350 | 1,246/1,350 | 3/450 |
| Keyword wording variants | 955/1,350 | 955/1,350 | 0/450 |
| Additional breadth check, hybrid | 19/20 | 20/20 | 0/10 |
| Additional breadth check, keyword | 18/20 | 18/20 | 0/10 |
| New MCP suite, first run per host | 133/150 | 137/150 | 1/50 |
| New MCP suite, final retest per host | 135/150 | 138/150 | 1/50 |
| Catalog holdout, strict ID | 689/1,164 | 760/1,164 | No unrelated prompts |

The strict public set uses one exact ID per prompt. It informed development. Hybrid search answered 148 of 150 positive requests, so 137/148 or 92.6% had the expected first pick. The small [breadth suite](breadth.jsonl) accepts one of several public names. Its minimum first and top-three rates are 90% and 95% for hybrid search, 75% and 80% for keyword search, with zero unrelated matches allowed.

The [new suite](generalization.jsonl) uses 150 newly authored prompts covering 125 distinct names with one expected guide name per task, plus 50 unrelated requests. The prompts and labels were frozen before scoring. The initial 88.7% precision prompted changes to ambiguous matches using development data. The retest measures regression performance. It is no longer a blind evaluation. Each host received the same requests, so the seven runs provide 200 distinct prompts, not 1,400 independent samples. The benchmark starts a separate built MCP process in a temporary home per host, with Bash enabled and no agent hints. It tests the protocol and host configuration. It cannot determine whether a live assistant invokes the tool or follows its advice.

| MCP host | First correct among all answered | Top-three accuracy | False positives | Warm p95 |
|---|---:|---:|---:|---:|
| Claude Code | 135/149 | 92% | 2% | 130 ms |
| Codex | 135/149 | 92% | 2% | 104 ms |
| Antigravity | 135/149 | 92% | 2% | 106 ms |
| Gemini CLI | 135/149 | 92% | 2% | 114 ms |
| OpenCode | 135/149 | 92% | 2% | 125 ms |
| Cursor | 135/149 | 92% | 2% | 158 ms |
| Copilot | 135/149 | 92% | 2% | 99 ms |

The release gate requires first-choice precision above 90% across all answered tasks, at least 85% top-three accuracy and no more than 5% of unrelated requests answered. The agent benchmark also checks warm p95 below 300 ms. Desktop timing varies with concurrent workloads. The private release command `pnpm benchmark --budgets` still requires distinct golden IDs and unrelated requests supplied by the release operator. The public and generated datasets cannot replace that gate.

Two public resource checks measured 2.07 to 2.13 seconds to the first reply, 126 to 130 ms warm p95, 332 to 337 MiB peak memory and at most 130 tokens per response. The clean installation used 123.2 MiB including its expanded runtime. The 455 configuration checks include a website with Stripe payments and Vercel deployment. All seven hosts with Bash returned `frontend-design`, `stripe-integration` and `vercel-deploy` in order.

**Catalog-wide limitation.** The final reserved-prompt test returned results for 1,047 of 1,164 requests. First-choice precision among answered requests was 65.8%. The top three matched 65.3% by ID and 67.7% by name. It first measured 758 exact top-three hits before a retest reached 760. This is materially below the target on specialized tasks. The prompts came from the same generation process as training, so this is a check for unseen wording across the catalog, not an independent sample of real users.

## How the profiles work

Every guide gets a 384-dimensional vector computed from seven local development requests. The package stores a quantized centroid and an index of hashed terms weighted by frequency across guides. The two files total about 1.2 MB. The runtime never opens the development prompts and makes no network calls for inference. An exact match on the ID, version, name and description binds each profile to a guide. An unknown revision uses the existing text and passage search. A release profile audit fails if any guide lacks a matching centroid.

A separate 2.86 MB binary index stores hashed terms, passage numbers and capability weights. Startup validates the catalog metadata, passage bytes and cache checksum before using it. A missing or outdated cache falls back to building the index locally. The profile check rebuilds the index and compares it byte for byte.

The hybrid router compares a query with the learned goal, title, description and passages, and adds evidence from distinctive words. It can accept a clear leader early, resolve a close match using an explicit guide name, keep supported alternatives or abstain. A small set of rules handles common web briefs, testing and review requests. Multiple goals use at most three separate searches plus a combined fallback if none match. Multi-step prompts may therefore take longer than a single request. Bash availability, agent restrictions, blocked skills, conflicts and the research setting still apply.

## Rebuilding and validating profiles

The ordinary build uses the checked-in weights. To retrain, supply the local catalog, the pinned model files and the validated development batches in `catalog/.work/evals/done`. Run `pnpm build`, `pnpm train:intents`, `pnpm build` again and `pnpm check:profiles`. Keep the weights and `benchmarks/training.bin` together in the revision. The latter contains only normalized prompt fingerprints and stays outside the npm package.

For each ID the deterministic split reserves the original diagnostic slot and the next two positions in cyclic order. The remaining seven form the 8,400 training examples. The old pipeline self-tests cover the source batches, so those self-tests are no longer evidence of unseen accuracy. `pnpm benchmark:catalog` uses the second reserved example per visible skill. The third remains unused. A normalized fingerprint check rejects training overlap in the public and private evaluation suites. The private check also rejects duplicates and reuse of the 430 distinct public prompts. This detects punctuation, case and spacing changes but cannot detect paraphrases.

## Historical results for phases 1 to 4

The baseline is the local shared router immediately before phases 1–4. Both runs used the same 1,200-skill catalog, local models and task labels, with no agent hints. First-choice accuracy and top-three accuracy include unanswered tasks. Precision uses only answered positive tasks. False positives count unrelated requests receiving any result.

| Original prompts | Correct first | Correct in top three | Answered | Precision | False positives |
|---|---:|---:|---:|---:|---:|
| Hybrid before | 100/150 | 100/150 | 115/150 | 87.0% | 3/50 |
| Hybrid after | 108/150 | 109/150 | 125/150 | 86.4% | 3/50 |
| Keyword before | 65/150 | 74/150 | 100/150 | 65.0% | 16/50 |
| Keyword after | 75/150 | 78/150 | 102/150 | 73.5% | 3/50 |

| Wording variants | Correct first | Correct in top three | Answered | Precision | False positives |
|---|---:|---:|---:|---:|---:|
| Hybrid before | 782/1,350 | 790/1,350 | 868/1,350 | 90.1% | 8/450 |
| Hybrid after | 891/1,350 | 898/1,350 | 992/1,350 | 89.8% | 25/450 |
| Keyword before | 300/1,350 | 343/1,350 | 553/1,350 | 54.2% | 132/450 |
| Keyword after | 451/1,350 | 473/1,350 | 620/1,350 | 72.7% | 39/450 |

The extra hybrid recommendations reduced missed opportunities. They also included 17 additional wrong answers on unrelated variations. The next evaluation should measure rejection of conversational, out-of-domain prompts on a fresh blind set. Local hybrid p95 query time was 230 ms before and 223 ms after on the original prompts, and 241 ms before and 277 ms after on the variants. These desktop timings include concurrent development activity. See [raw counters and input hashes](routing-results.json).

## What the checks exercise

The pipeline extracts descriptive phrases, concepts, task examples and exclusions. It uses public metadata alone for link-only guides. Older installed catalogs keep their original signed files. The hybrid index derives missing profiles using descriptions and up to three local body chunks. Keyword-only routing can use descriptions when no local body index is available. The profile audit verifies the schema and checks that every guide has triggers.

All 1,200 local records produced triggers, capabilities and concepts. The extractor found explicit examples in 394 records and exclusions in 218. It leaves missing examples and exclusions empty.

The shared router combines passage similarity and term overlap with a weighted capability index. It considers up to 40 candidates across the three signals, keeps a fast path for clear matches and can score up to eight distinct candidates on uncertain searches. Agent compatibility, blocked skills, research visibility and Bash requirements still apply.

The agent check runs the built MCP server in temporary homes and exercises the keyword router separately. It tests all seven supported agent configurations, with and without Bash, and sends different context values for identical task text. It does not launch the desktop apps or measure how often their models decide to call Skillpick.

Optional MCP input can look like this.

```json
{
  "task": "Show where the slowdown is coming from",
  "context": {
    "intents": ["trace requests between services"],
    "technologies": ["OpenTelemetry"],
    "task_type": "debugging"
  }
}
```

Each list accepts up to six strings of 80 characters each. The action is limited to 48 characters. The original task remains required. The assistant supplies these hints through its existing MCP call and no extra hosted inference service is needed.
