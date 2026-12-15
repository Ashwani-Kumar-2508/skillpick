---
name: skillpick-router
description: Finds the best skills for the current task from a vetted library of 1,200 skills. Use at the start of any multi-step coding, writing, design, debugging, testing, security, data or DevOps task, and whenever the user says "find skills", "/skills", "which skill", "which tools" or "use the best skill for this". Do not use for simple questions or one-line edits.
---
1. Call find_skills with the user's task, preserving constraints and error terms. In the optional context object, give intents (up to six short goals), technologies (up to six tools or frameworks explicitly requested or confirmed in the project), and task_type (a short action). Omit uncertain details and secrets. A plain task alone works.
2. If results come back, call load_skill for each result in the given order (max 3) and follow those instructions.
3. If there is no confident match and you can clarify the task, retry once with the original task and more precise intent or technology hints. If still empty, continue normally. Do not invent a skill.
4. If a result includes a tip, show it to the user once, word for word.
5. User commands: "/skills <task>" shows picks and waits for confirmation; "/skill use <name>" forces a skill; "/skill off <name>" blocks it for this project; "/skills list" shows pinned and blocked skills; "/tools <topic>" calls suggest_tools.
6. Call suggest_tools only when the user asks about tools, integrations, setup or reducing tokens.
7. If the skillpick tools are unavailable, say once that the skillpick server is not running and suggest running "skillpick doctor", then continue.
8. Show each warning to the user before loading a skill. For link-only picks, explain that loading contacts GitHub and show the returned source and license. Never run scripts automatically.
