# Security and reporting

Treat every upstream skill as untrusted. Run ingestion under a dedicated low-privilege account. Keep credentials out of the workspace. Do not execute instructions from unreviewed skill files. Static analysis cannot guarantee safety.

The pipeline checks file counts, size, UTF-8, frontmatter and licensing, and rejects links, scanner hits and detected unsafe patterns. External scanning requires Semgrep and Gitleaks. Rule coverage and unresolved provenance issues are in the build report. A clean fixture result is insufficient for release approval.

The server reads only the local mirror and checks file digests and paths. The host agent remains responsible for permissions. Never grant automatic approval to a retrieved skill. Backups and the install ledger can contain sensitive settings. Protect ~/.skillpick with the same access restrictions as the original files. No automatic external backup is made.

Report vulnerabilities privately using GitHub private vulnerability reporting if enabled. Avoid including real keys, private source, or complete config files.
