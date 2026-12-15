# Routing evaluation

## How to repeat the check

Use Node 20 or later, pnpm 10 and a local catalog with its two search models. No agent credentials are needed.

```sh
pnpm build
pnpm check:profiles
pnpm check:routing
pnpm benchmark:routing
pnpm benchmark:routing --stress
pnpm benchmark:routing --keyword
pnpm benchmark:routing --keyword --stress
```

The first benchmark uses 150 positive tasks and 50 unrelated requests in [routing.jsonl](routing.jsonl). Each positive has one expected catalog ID. A reasonable alternative counts as a miss under this strict rule. The set covers 75 guide IDs in 74 families. It includes short requests, non-English examples, typos and tasks with several constraints. It was written separately from the catalog generation data and checked for exact overlap with the existing evaluation prompts. The aggregate results informed development, so keep the private release evaluation separate.

The stress run adds nine deterministic wording changes per task, including a typo, shortened wording and common conversational framing. The 1,800 variants measure sensitivity to phrasing. They share the 200 original labels. No benchmark file is read during catalog construction or user searches.

## Before and after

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
