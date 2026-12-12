# Build report
npm view skillpick returned 0.3.19. Using @piyush01singh/skillpick (registry returned 404 for that name). No skp on build PATH. npm controls global bin linking and cannot conditionally skip a colliding alias. Check before global install. No publishing authorized.
M2 benchmark harness provided. Prompt sets intentionally empty due to the explicit prohibition on generating skill eval prompts. Threshold 0.56 provisional until M8. Benchmark CLI currently measures keyword retrieval.
 
M3 and M4 limitations
- Contract tests cover SDK stdio and custom Skills requests. Full 2026 protocol negotiation and real clients unverified. No slash command registration. Tool schema and fixture response tested, long custom IDs could exceed response budget.
- User scope only. Direct Claude config edits for transactional backups. No SessionStart hook. Native installation supports UTF-8 files only. Doctor repair uses stored ownership, cannot recreate every deleted file. Backups retained locally. Check PATH for alias conflicts.
- Offline verification needs cosign and provisioned trust roots. Release identity pinned to v1.0.0, no live signed bundle yet. npm gitHead comparison pending. Not all listed failure injections or platform combinations exercised.
