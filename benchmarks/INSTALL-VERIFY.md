# Windows clean-install verification

Tested on 15 December 2026 with Node 22.16. Installed the npm preview and the locally packed candidate separately under isolated global prefixes and user profiles. The candidate archive SHA-256 is `155759E54E0F364111AB433E8E0A38228FC88604A8B90E43FA03386751728CF8`. Both report version 1.0.0-preview.1. The registry version does not contain the fixes.

## Reproduce in a disposable Windows profile

Use a clean account since installation writes agent configuration. Run from the directory containing the archive.

```powershell
npm install -g ./skillpick-clean-install.tgz
skillpick update
skillpick install --agent antigravity codex claude-code opencode gemini-cli cursor copilot --yes
skillpick doctor
```

The update fetched the signed catalog and model files. Doctor reported 1,200 skills and hybrid search. The downloaded catalog.json SHA-256 matched the local evaluation catalog. Restart the host and check whether the agent calls find_skills and load_skill. This test launched each configured MCP command with an SDK client. It did not exercise host UIs or automatic tool selection.

All seven configurations picked frontend-design for “build a login page”, frontend-patterns for “build a login page using next js” and find-bugs for “find bugs in my code”. In the final run, 16 of 21 first-choice bodies loaded. The five errors involved frontend-design, a link-only skill fetched from raw.githubusercontent.com. A separate connection check to that host timed out. All five failed loads succeeded on manual retries with the same package after connectivity recovered. An earlier run loaded all 21. Network availability matters for link-only guides.

## Accuracy and coverage

The [fixed benchmark](ROUTING.md) measured 100/150 correct first choices before phases 1–4 and 108/150 after those phases. With the final fallback, 108/150 were correct first, 109/150 were in the top three, and 127/150 received a result. Unrelated requests receiving a result rose from 3/50 to 4/50. The historical stress results in that report predate this fallback.

The tables below show first choices without hints. A dash means no recommendation. These measure coverage. For example, a PayPal-specific recommendation assumes a provider the user did not specify.

### Development examples

| Request | npm preview | Candidate |
| --- | --- | --- |
| build a login page | - | frontend-design |
| build a login page using next js | landing-page-generator | frontend-patterns |
| make a nice looking website for my bakery | - | frontend-design |
| make my site look good on phones | - | responsive-design |
| help me fix a bug | focused-fix | focused-fix |
| find bugs in my app | dogfood | dogfood |
| check my changes for mistakes | template-validation | code-review |
| my website is slow | - | performance-optimization |
| write tests for my python code | - | python-testing |
| run my tests every time I push code to github | - | ci-cd-pipeline-builder |
| put my app in a container | prisma-postgres-setup | docker-patterns |
| make my database queries faster | - | sql-database-assistant |
| add payments to my website | - | paypal-integration |
| help new developers understand this repo | - | scan |
| write a readme for my app | readme-polish | readme-polish |
| make a slide deck | baoyu-slide-deck | baoyu-slide-deck |
| can you help me with this | - | - |
| what color is the sun | - | - |
| tell me a funny story | - | - |

### Additional everyday wording

Ten of 16 coding requests returned a loadable guide. Both unrelated requests returned nothing. I supplied a short intent manually for the six misses. Three returned guides on retry. No agent generated these hints during this test.

| Request | Candidate | Manual retry input | Retry result |
| --- | --- | --- | --- |
| I want a signup screen for my app | signup |  |  |
| Make a portfolio website for a photographer | frontend-design |  |  |
| I need a shop that takes credit cards | - | online checkout payment processing | - |
| The page looks broken on my phone | design-qa |  |  |
| I need to track down a crash | debugging-strategies |  |  |
| Can you spot problems in my code | - | code review find bugs | find-bugs |
| Explain what this project does | - | codebase onboarding repository architecture | codebase-onboarding |
| I want to test my React components | react-testing |  |  |
| Speed up my SQL query | sql-database-assistant |  |  |
| Write release notes from my recent commits | changelog-generator |  |  |
| Turn my notes into slides | md-slides |  |  |
| I want to see my server stats in graphs | - | monitoring metrics dashboard | - |
| Show me how to index my Postgres tables | postgres-patterns |  |  |
| Can you create a REST service | - | REST API design | api-design-principles |
| Set up alerts when the server goes down | - | uptime monitoring alerting | - |
| My tests keep failing | debugging-and-error-recovery |  |  |
| What day is tomorrow | - |  |  |
| Give me some dog names | - |  |  |
