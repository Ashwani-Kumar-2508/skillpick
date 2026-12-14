import { Router } from "../packages/core/src/router";
import { fixtures } from "../test/fixtures/catalog";

// Use the real keyword router with three self-contained examples.
const examples = [
  {
    name: "github-actions",
    description:
      "Create a GitHub Actions workflow to run tests on every pull request.",
    tip: "Create a workflow in .github/workflows, trigger it on pull_request, and run the same test command you use locally.",
  },
  {
    name: "playwright-testing",
    description: "Write Playwright browser tests for a login form.",
    tip: "Test a successful login and an invalid password. Check the message the user sees in each case.",
  },
  {
    name: "incident-postmortem",
    description:
      "Write an incident postmortem with a timeline and follow-up actions.",
    tip: "Start with user impact, reconstruct the timeline, then assign an owner and a due date to each follow-up.",
  },
];

const skills = examples.map(({ name, description }, i) => ({
  ...fixtures[i],
  id: "demo/skills/" + name,
  name,
  description,
  family: name,
}));
const task = process.argv.slice(2).join(" ").trim() || examples[0].description;
const reply = await new Router(skills).find(task);
console.log("Task:", task);
if (!reply.results.length)
  console.log(
    "No confident match. Try GitHub Actions, Playwright, or an incident postmortem.",
  );
for (const result of reply.results) {
  const example = examples.find((x) => x.name === result.name)!;
  console.log("\n" + result.name + " — " + result.why);
  console.log(example.tip);
}
