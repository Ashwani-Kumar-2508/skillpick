# Test matrix

Sections 19 and 20 of the build brief. The initial audit found 20 Vitest cases. The audit reached 52 cases. The final suite has 118 passing individual cases, counting each parameterized example once. Multiple rows may use one case. Paths are relative to the repository root. Hardware, permission and network faults use controlled simulations. No real evals are generated.

| Area | Requirement | Test file | Test name |
| --- | --- | --- | --- |
| Routing | Empty query | test/router.test.ts | limits, negatives and fusion |
| Routing | One-word task | test/router.test.ts | deterministic and cached |
| Routing | Long task truncated before tail | test/audit.test.ts | truncates before the trailing keyword and penalizes non-English matches |
| Routing | Non-English confidence | test/audit.test.ts | truncates before the trailing keyword and penalizes non-English matches |
| Routing | Family tie | test/router.test.ts | filters and chains |
| Routing | Forced missing | test/router.test.ts | filters and chains |
| Routing | Forced incompatible | test/router.test.ts | filters and chains |
| Routing | Blocked only match | test/router.test.ts | filters and chains |
| Routing | Conflicting pins | test/router.test.ts | filters and chains |
| Routing | Blocked chain step | test/router.test.ts | filters and chains |
| Routing | Below threshold | test/router.test.ts | limits, negatives and fusion |
| Routing | Inaccessible cwd | test/router.test.ts | limits, negatives and fusion |
| Routing | Repeated queries | test/router.test.ts | deterministic and cached |
| Routing | Secrets never logged | test/audit.test.ts | reports keyword-only offline and does not log a query secret |
| Routing | Monorepo with over 20 dependencies | test/faults.test.ts | counts manifest dependencies and drops superseded results |
| Install | Missing agent explicitly selected | test/audit.test.ts | creates missing agent config only for explicit selection |
| Install | Missing config | test/audit.test.ts | creates missing agent config only for explicit selection |
| Install | JSONC comments and trailing comma | test/cli.test.ts | runs packaged CLI for every adapter |
| Install | TOML | test/cli.test.ts | runs packaged CLI for every adapter |
| Install | Spaces and Unicode in paths | test/cli.test.ts | runs packaged CLI for every adapter |
| Install | Double install | test/cli.test.ts | runs packaged CLI for every adapter |
| Install | Invalid JSON | test/audit.test.ts | preserves invalid config bytes |
| Install | Same-name entry | test/cli.test.ts | rejects a colliding personal config and recovers an interrupted write |
| Install | Interrupted install recovery | test/cli.test.ts | rejects a colliding personal config and recovers an interrupted write |
| Install | Read-only file | test/audit.test.ts | refuses a read-only config |
| Install | No home write access | test/audit.test.ts | aborts before writes on denied home access |
| Install | Node under 20 | test/audit.test.ts | rejects Node 18 before dispatch |
| Install | Moved Node | test/faults.test.ts | handles moved Node, Unicode homes and manual TOML edits |
| Install | Two Node paths | test/faults.test.ts | handles moved Node, Unicode homes and manual TOML edits |
| Install | WSL versus Windows home | test/audit.test.ts | keeps Linux and Windows homes separate |
| Install | Uninstall after manual edits | test/cli.test.ts | preserves manual edits |
| Install | Missing backup directory | test/audit.test.ts | restores via ledger without backup directory |
| Install | Locked files EBUSY and EPERM | test/audit.test.ts | retries locked rename %s |
| Install | Native runtime quarantine, mocked WASM | test/audit.test.ts | loads mocked WASM after native quarantine without network |
| Runtime | Corrupt index or bundle | test/cli.test.ts | atomic activation, invalid signature, corruption and rollback |
| Runtime | Bad signature | test/cli.test.ts | atomic activation, invalid signature, corruption and rollback |
| Runtime | Rollback | test/cli.test.ts | atomic activation, invalid signature, corruption and rollback |
| Runtime | Missing models | test/audit.test.ts | continues with zero cached models after offline download failure |
| Runtime | Offline without downloads | test/audit.test.ts | continues with zero cached models after offline download failure |
| Runtime | Failed update download | test/inprocess.test.ts | runs commands and serves SDK requests in an isolated home |
| Runtime | Disk full during update | test/audit.test.ts | keeps active pointer on disk full |
| Runtime | Two writer processes | test/audit.test.ts | rejects another writer process while locked |
| Runtime | Crash with pending request and restart | test/audit.test.ts | restarts a server killed with a pending request |
| Runtime | Malformed JSON-RPC followed by valid request | test/server.test.ts | stdio protocol |
| Runtime | Huge skill | test/faults.test.ts | rejects oversized files, digest changes, symlink escapes, lock conflicts and stale indexes |
| Runtime | Escaping symlink | test/faults.test.ts | rejects oversized files, digest changes, symlink escapes, lock conflicts and stale indexes |
| Runtime | Lock conflict markers | test/faults.test.ts | rejects oversized files, digest changes, symlink escapes, lock conflicts and stale indexes |
| Runtime | Path traversal | test/audit.test.ts | blocks encoded and platform-specific path variants |
| Runtime | Script skill without Bash | test/router.test.ts | filters and chains |
| Runtime | Light fallback | test/audit.test.ts | returns light mode when bash is unavailable |
| Runtime | Offline search | test/audit.test.ts | reports keyword-only offline and does not log a query secret |
| Runtime | Clock skew | test/telemetry.test.ts | consent, clock skew, strict event data, rate limit and deletion |
| Tools | Already installed | test/faults.test.ts | never launches a tool to detect it, discloses RTK ambiguity and account needs |
| Tools | RTK collision | test/faults.test.ts | never launches a tool to detect it, discloses RTK ambiguity and account needs |
| Tools | Detection never runs the tool | test/faults.test.ts | never launches a tool to detect it, discloses RTK ambiguity and account needs |
| Tools | Unsupported OS | test/audit.test.ts | discloses unsupported OS, API key and account |
| Tools | Needs account and key | test/audit.test.ts | discloses unsupported OS, API key and account |
| Pipeline | Endpoint down mid-batch, retries and mocked fallback | test/audit.test.ts | retries endpoint outage mid-batch then uses mock fallback |
| Pipeline | Invalid external JSON | test/pipeline.test.ts | resumes, rejects invalid batches and combines imports with mock outputs |
| Pipeline | Restart after interruption | test/pipeline.test.ts | resumes, rejects invalid batches and combines imports with mock outputs |
| Pipeline | Invalid local and fallback output | test/audit.test.ts | rejects malformed local and fallback output and retains todo |
| Pipeline | GitHub rate limit | test/audit.test.ts | retries GitHub rate limits with backoff |
| Pipeline | Deleted repository on resume | test/audit.test.ts | rejects a deleted upstream on resume |
| Pipeline | Unknown done ID | test/audit.test.ts | rejects %s batch ids |
| Pipeline | Missing done ID | test/audit.test.ts | rejects %s batch ids |
| Pipeline | Duplicate done ID | test/audit.test.ts | rejects %s batch ids |
| 20.1 | Record and frontmatter schemas | test/schema.test.ts | rejects unsafe records |
| 20.1 | Parsers and JSONC merge | test/cli.test.ts | merge properties and conflicts |
| 20.1 | TOML merge | test/faults.test.ts | handles moved Node, Unicode homes and manual TOML edits |
| 20.1 | Scoring, threshold, RRF and cosine | test/router.test.ts | limits, negatives and fusion |
| 20.1 | Dedupe | test/pipeline.test.ts | resumes, rejects invalid batches and combines imports with mock outputs |
| 20.1 | Conflict and compatibility filters | test/router.test.ts | filters and chains |
| 20.1 | Sanitizer and path guards | test/server.test.ts | budget and guards |
| 20.2 | Idempotent merge with unrelated keys | test/cli.test.ts | merge properties and conflicts |
| 20.2 | Byte-identical install and uninstall property | test/audit.test.ts | round trips arbitrary unrelated JSONC byte for byte |
| 20.2 | Traversal property | test/audit.test.ts | blocks encoded and platform-specific path variants |
| 20.2 | Deterministic ranking property | test/router.test.ts | deterministic and cached |
| 20.3 | Defanged rule samples and clean control | test/pipeline.test.ts | detects every security sample |
| 20.3 | Injection neutralized at load | test/audit.test.ts | neutralizes injection in a hash-valid mirrored skill |
| 20.4 | 30 inputs, under five minutes, mock LLM, exclusions, exact count, import, requeue, resume | test/pipeline.test.ts | resumes, rejects invalid batches and combines imports with mock outputs |
| 20.5 | Stdio tools, extension methods, validation, stdout and response budget | test/server.test.ts | stdio protocol |
| 20.5 | Tool schema size | test/server.test.ts | budget and guards |
| 20.6 | Hit@1, Hit@3, family Hit@1 and negative FPR | test/audit.test.ts | computes four benchmark metrics with fixture labels |
| 20.6 | Adaptive depth, close scores, blocked and forced skills, chunk integrity | test/adaptive.test.ts | local hybrid routing and digest validation |
| 20.6 | Diagnostic splits, label validation, rerank limits | test/benchmark.test.ts | family separation and targeted negatives |
| 20.7 | Packaged CLI against seven fake homes | test/cli.test.ts | runs packaged CLI for every adapter |
| 20.8 | Three OS by three Node versions | test/audit.test.ts | checks the nine CI combinations |
| 20.9 | Fixture latency and package size | test/audit.test.ts | checks fixture latency and distribution size budgets |
| 20.10 | Offline with no models | test/audit.test.ts | reports keyword-only offline and does not log a query secret |
| 20.11 | Corrupt index | test/faults.test.ts | rejects oversized files, digest changes, symlink escapes, lock conflicts and stale indexes |
| 20.11 | Missing runtime | test/faults.test.ts | falls back if both model runtimes are missing |
| 20.11 | Locked files | test/audit.test.ts | retries locked rename %s |
| 20.11 | Disk full | test/audit.test.ts | keeps active pointer on disk full |
| 20.11 | Terminated update | test/audit.test.ts | survives abrupt termination during update staging |
| 20.12 | Combined router and schema budget | test/server.test.ts | budget and guards |
| 20.12 | Response budget | test/server.test.ts | stdio protocol |
| Pipeline | Mandatory scanners | test/preflight.test.ts | requires %s before ingestion |
| Pipeline | No model on default import | test/exchange.test.ts | external is default and imports without a model call |
| Pipeline | Confirmation and time estimate | test/exchange.test.ts | estimates actual partial batch and cancels before inference |
| Pipeline | Default local cap | test/exchange.test.ts | limits local generation to five pending batches across both workers |
| Pipeline | Explicit cap and --yes | test/exchange.test.ts | uses a custom cap and skips confirmation only with yes |
| Pipeline | Source counts | test/exchange.test.ts | counts mixed per-skill sources and preserves accepted imports |
| Pipeline | Invalid status and correction | test/exchange.test.ts | tracks invalid files and clears requeued state on correction |
| Pipeline | Isolated dry run | test/dry-run.test.ts | isolates 30 fixture inputs and stops at handoff without any network or generation |
| 20.3 | Real Semgrep and Gitleaks controls | scripts/scanner-check.ts | clean control, Semgrep ERROR and Gitleaks match |
| 20.6 | 150 golden and 50 negative records | scripts/acceptance.mjs | golden examples, negative examples |
| 20.9 | 500 ms startup and idle RSS | scripts/acceptance.mjs | server startup and idle RSS |
| 20.9 | 150 MB including dependencies | scripts/acceptance.mjs | installed footprint |
| 20.9, 20.12 | Hybrid latency, RSS and response tokens | scripts/acceptance.mjs | full catalog routing |
| 20.12 | Router alone | scripts/acceptance.mjs | router body tokens |

## Production preflight regressions

The 22 cases in test/production.test.ts check download and cache integrity, native runtime failures, explicit keyword-only consent, authenticated GitHub resolution and atomic YAML edits, invalid or inaccessible repositories, and the first-blocker checklist. test/preflight.test.ts checks the CLI scanner failure path without ingestion.

## Inclusion tests

All cases below are in `test/tiers.test.ts`.

| Behavior | Test |
| --- | --- |
| Ranking and discovery | ranks equal standard results before caution and returns link-only without fetching |
| Hidden and excluded items | gates cached, forced and direct access on current pack opt-in |
| Persistent opt-in | persists pack enable and disable across CLI processes |
| Link integrity | fetches only declared pinned files and verifies their size and digest |
| 13 marker fixtures | applies inclusion policy to {rule name} |
| Ambiguous patterns | separates outside persistence and credential theft from ambiguous mentions |
| Files and YAML | flattens internal links and skips escaped links and invalid support files |
| Shortfall, ids and licensing | builds a short fixture with inherited and unclear licenses, collisions and a redacted rejection |
| Unicode | accepts international names and preserves repaired main files |
| License precedence | keeps uncertain pack licenses linked even when the pack is enabled |

## Developer isolation

Three cases in `test/isolation.test.ts` check trusted Vitest, coverage, TypeScript and pnpm roots, Git, ESLint, Prettier and Semgrep exclusions, and cache path and junction validation. The separate `scripts/scanner-check.ts` control checks real Semgrep discovery against synthetic ignored folders outside Git and verifies targeted scanner operation.

## Operator-only gates

Run `node scripts/acceptance.mjs <isolated-install-root>` after supplying the production catalog, model files and externally authored benchmark sets. These checks are outside the fixture count. The real hybrid catalog is available locally. [M8 diagnostics](M8_BENCHMARK.md) cover existing skill-specific labels only. **MISSING** inputs are the approved golden and negative records and measured isolated release installation. The no-generation instruction takes precedence. Mock tests do not certify third-party scanners, model behavior, hardware performance or agent applications.
