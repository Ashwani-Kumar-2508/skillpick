# Privacy

Queries, task text, project filenames and source code are never sent by the router. Search reads top-level filenames and selected dependency manifests and keeps recent results in process memory. No remote embedding or generation is enabled. The build pipeline separately contacts GitHub, and local eval mode uses a loopback server. Online preview installation and updates contact GitHub for the catalog and Hugging Face for missing or changed pinned model files. Those hosts receive your IP address and the requested paths. No prompt is included. Loading a link-only file sends the upstream repository, commit and file path to raw.githubusercontent.com, which also sees the requesting IP address. No GitHub token or search query is attached.

Telemetry defaults to off. Interactive setup asks once. Unattended setup leaves it off. The feedback log in ~/.skillpick/logs/feedback.jsonl stores IDs and outcomes locally even if sharing is disabled.

- `skillpick telemetry status` reports consent.
- `skillpick telemetry on` enables a pending queue of up to 100 events. A deployment operator must configure SKILLPICK_TELEMETRY_URL with an HTTPS Worker URL to enable delivery. No endpoint is configured by default.
- `skillpick telemetry show` lists queued events. Fields are a random installation UUID, agent, OS, version, public catalog skill ID, action, outcome, engine and elapsed milliseconds. This is pseudonymous. An installation can be recognized across days.
- `skillpick telemetry off` deletes the queue, UUID and send timestamp. Previously delivered records cannot be recalled.

Delivery is attempted on activity after 24 hours, at most once per 24 hours. A busy queue can drop events. The optional Worker stores one batch per UUID per UTC day in D1. It writes no IP addresses or request headers to the database. Network providers can process IP addresses for transport. Disable provider request logging before deployment. There is no production deployment or automatic retention job in this repository.

To self-host, bind a D1 database to DB, apply packages/telemetry-worker/schema.sql and deploy packages/telemetry-worker/src/index.ts with an ES module compatible bundler. Use only a Workers Free account and monitor limits.
