# M8 routing benchmark, 14 December 2026

## Adaptive follow-up

The adaptive profile met the provisional 90% positive-answer precision and 300 ms warm p95 targets on a new sample. It remains opt-in. On the fresh run, model and index initialization through the first query took 3,129 ms and peak sampled RSS was 426 MiB. These are above the separate 2,500 ms and 350 MiB budgets. Diagnostic startup timing begins just before loading the router and excludes parsing the catalog and sampling tasks.

| Metric | Rerun baseline | Adaptive | Adaptive fresh |
| --- | ---: | ---: | ---: |
| Positive prompts | 50 | 50 | 150 |
| Answered positives | 22 | 24 | 75 |
| Correct first choice | 19 | 22 | 71 |
| Positive-answer precision | 86.4% | 91.7% | 94.7% |
| Hit@1 including abstentions | 38% | 44% | 47.3% |
| Hit@3 | 40% | 44% | 47.3% |
| Family Hit@1 | 42% | 44% | 48.7% |
| Positive coverage | 44% | 48% | 50% |
| Targeted negative violations | 0/25 | 0/25 | 1/50 |
| Median query time | 2,711 ms | 106 ms | 101 ms |
| Warm p95 | 3,213 ms | 161 ms | 172 ms |

The first two columns use the same original comparison prompts. The initial adaptive trial answered 33 positives with 26 correct. The stricter variant abstains on more ambiguous cases and checks a longer passage when matching signals disagree. These changes used the original comparison errors, so treat both original splits as development data. The last column uses additional families sampled only after the profile was fixed. All three runs used the same catalog manifest and ran sequentially. The timed measurements exclude the first task per split.

The fresh profile made 482 reranker calls for 200 requests. It answered 22 of the 50 targeted negatives, returning the explicitly excluded skill once. The other 21 answers have no global relevance judgment. The precision denominator above is answered positive prompts only. 75 of 150 fresh positives went unanswered. The independent release benchmark is still required before claiming 90% overall precision or a global false-positive rate.

## Initial decision

Keep the default hybrid router at 20 candidates and a 0.56 score cutoff. The experimental profile reranks three candidates with the same body excerpts and a 0.35 cutoff. It was much faster but made four extra wrong first choices for one additional correct answer on the comparison split. The observed difference of one hit is too small to establish an accuracy gain. Neither profile met the 300 ms warm p95 budget in this run.

## Comparison results

Both profiles saw the same 50 positive prompts and 25 skill-specific negatives from 75 families that were excluded from tuning.

| Measure | Default | Experimental |
| --- | ---: | ---: |
| Correct first result | 19/50 (38%) | 20/50 (40%) |
| Correct result in first three | 20/50 (40%) | 20/50 (40%) |
| Correct family first | 21/50 (42%) | 22/50 (44%) |
| Wrong first result on a positive | 3 | 7 |
| No result on a positive | 28 | 23 |
| Correct first result among answered positives | 19/22 (86.4%) | 20/27 (74.1%) |
| Excluded skill returned on its negative | 0/25 | 0/25 |
| Any result on a negative | 8/25 | 11/25 |
| Median query time | 2,802 ms | 508 ms |
| 95th percentile query time | 3,294 ms | 625 ms |

**The 90% release precision target is unverified.** An existing negative says a particular skill is wrong. Another skill may be correct. Returning zero excluded skills does not establish the false-positive rate for requests that should return no skill. The positive-only precision above also excludes those requests. These evaluations previously influenced catalog selection.

## Where matches were lost

Before reranking, the expected skill was in the first three fused candidates on 30/50 positives, in the first ten on 38/50 and in the first twenty on 43/50. A three-candidate cutoff made 20 positives unreachable. Among the 30 reachable cases the candidate returned 20 correct results, nine abstentions and one wrong first result. For example, a request labeled for Android Gradle Plugin migration switched from the correct result to a mobile ads migration skill.

These observations motivated the adaptive follow-up above.

## Method and reproduction

The run used the existing 1,200-skill catalog, both local models, the default visibility policy and no project context. Manifest SHA-256 was `27c5b814c93feb20fab171ebfbe808463f562ba4c323b63a85d08110e5fbc60b`. No ingestion, catalog rebuild or full self-test ran.

The diagnostic orders visible skill IDs by a fixed hash, selects one existing prompt per family and skips duplicate tasks. Each split has 50 positives and 25 targeted negatives. The first split was used to compare excerpt length, score cutoffs and candidate counts. It produced 23/50 correct first results at baseline and 24/50 with the chosen experiment. The second split supplied the comparison above. Query hashes were identical between profiles. Latency excludes the first query per split and includes the local models. Runs overlapped with other measurements on the same laptop. Treat these timings as directional until repeated in isolation.

From the repository root, use the following commands sequentially. They require the existing catalog, accepted batches and the local runtime files in dist. Run `pnpm runtime` if the runtime files are missing.

```powershell
pnpm benchmark:diagnostic
pnpm benchmark:diagnostic --candidate
```

Local per-query files under `catalog/.work/m8/` contain hashed tasks, expected labels, results and timings. Each diagnostic run replaces its own output file. The release datasets remain separate. Once independently authored golden and no-match records are available, run `pnpm benchmark` and `pnpm benchmark --budgets` with the default profile. Use `--candidate` for a separate experiment. The benchmark requires both models and rejects duplicate tasks and labels that do not match visible catalog entries.

## Adaptive retrieval

This profile builds an in-memory term index over the existing catalog chunks. It counts a term once per skill for inverse document frequency and once per chunk for overlap. A rare term in a relevant passage can therefore help a match even if it is absent from the description. The retrieval score combines header and best-chunk cosine similarity (35/65) with a 0.6 bonus scaled by weighted term coverage in the header and best passage (40/60). The score is a ranking signal, not a probability.

The router filters incompatible, disabled and blocked entries before computing the lead over second place. A lead of at least 0.06 with sufficient lexical and semantic evidence sends one candidate to MiniLM. Other leads of at least 0.03 send two. Closer matches send four. Each first comparison uses up to 341 characters of title, description and query-relevant text. When a clear winner gets a model score below 0.5, a second check uses up to 720 characters from the opening if it differs. Ambiguous results require a combined score of at least 0.65 and a lead of at least 0.08 over the runner-up. Linked entries use metadata only. A strong lead with at least two informative matching terms can survive a weak excerpt score. The normal quality, context, preference, conflict and family rules still apply.

Use the following commands one at a time against an existing local catalog with accepted evaluations. No pipeline command is needed.

```powershell
pnpm benchmark:diagnostic
pnpm benchmark:diagnostic --adaptive
pnpm benchmark:diagnostic --adaptive --fresh
```

The fresh sample uses 150 positives and 50 skill-specific negatives from 200 additional families. It excludes the earlier sample's families and normalized tasks. The held-out families still contributed to catalog selection. Only the independent benchmark can establish release precision. To compare on those independent records when available, use `pnpm benchmark --adaptive` and `pnpm benchmark --adaptive --budgets`. The baseline and the earlier `--candidate` remain selectable.

Set `SKILLPICK_ADAPTIVE=1` before starting a local runtime to opt in. Restart with the variable unset to restore the default. The benchmark CLI selects its profile explicitly regardless of this setting. Adaptive hybrid search requires the matching chunks.json. Signed installs verify the chunk digest before indexing. No generated index is persisted.
