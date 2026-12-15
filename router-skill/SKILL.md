---
name: skillpick-router
description: Finds the best skills for the current task from a vetted library of 1,200 skills. Use at the start of any multi-step coding, writing, design, debugging, testing, security, data or DevOps task, and whenever the user explicitly asks to use Skillpick or says "find skills", "/skills", "which skill", "which tools" or "use the best skill for this". Skip simple questions or one-line edits unless explicitly requested.
---
1. Call find_skills with the user's task, preserving constraints and error terms. For ambiguous, multilingual or multi-step requests, include context.intents with one concise search phrase per independent goal, most important first. Use standard technical terms in English when clear. Include the relevant technology in each phrase. Use context.technologies for tools shared across goals and task_type for the action. Never suggest tools the user excluded. Omit uncertain details and secrets. A plain task alone works.
2. Check the returned names and reasons against the original request and constraints. Skip unrelated or redundant picks. For ordinary tasks, call load_skill for the relevant picks in order (max 3) and follow their instructions. For /skills, show the picks and wait for confirmation before loading.
3. If there is no confident match and you can clarify the task, retry once with the original task and more precise intent or technology hints. If still empty, continue normally. Do not invent a skill.
4. If a result includes a tip, show it to the user once, word for word.
5. User commands: "/skills <task>" shows picks and waits for confirmation; "/skill use <name>" forces a skill; "/skill off <name>" blocks it for this project; "/skills list" shows pinned and blocked skills; "/tools <topic>" calls suggest_tools.
6. Call suggest_tools only when the user asks about tools, integrations, setup or reducing tokens.
7. If the skillpick tools are unavailable, say once that the skillpick server is not running and suggest running "skillpick doctor", then continue.
8. Show each warning to the user before loading a skill. For link-only picks, explain that loading contacts GitHub and show the returned source and license. Never run scripts automatically.
