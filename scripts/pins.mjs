import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { stringify } from "yaml";
const seeds = {
  ecc: ["affaan-m/ECC"],
  vendor: [
    "anthropics/skills",
    "vercel-labs/agent-skills",
    "vercel-labs/agent-browser",
    "supabase/agent-skills",
    "microsoft/azure-skills",
    "remotion-dev/skills",
    "shadcn-ui/ui",
    "stripe/ai",
    "cloudflare/skills",
    "google-labs-code/stitch-skills",
    "expo/skills",
    "microsoft/skills",
    "google-gemini/gemini-skills",
  ],
  named: [
    "DietrichGebert/ponytail",
    "cathrynlavery/diagram-design",
    "ayghri/i-have-adhd",
    "tt-a1i/archify",
    "cloudflare/security-audit-skill",
    "obra/superpowers",
    "mattpocock/skills",
    "nextlevelbuilder/ui-ux-pro-max-skill",
    "blader/humanizer",
    "pbakaus/impeccable",
    "Leonxlnx/taste-skill",
  ],
  data: ["K-Dense-AI/scientific-agent-skills"],
  defense: ["mukul975/Anthropic-Cybersecurity-Skills"],
  popular: [
    "sickn33/agentic-awesome-skills",
    "alirezarezvani/claude-skills",

    "wshobson/agents",
  ],
  framework: ["vuejs-ai/skills", "antfu/skills", "laravel/boost"],
  writing: ["coreyhaines31/marketingskills"],
  infra: ["hashicorp/agent-skills"],
  mobile: ["callstackincubator/agent-skills"],
};
const rows = [];
function api(path, filter) {
  return JSON.parse(
    execFileSync("gh", ["api", "repos/" + path, "--jq", filter], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
}
for (const [category, names] of Object.entries(seeds))
  for (const repo of names)
    try {
      const meta = api(
        repo,
        "{repo:.full_name,owner:.owner.id,license:.license.spdx_id,archived:.archived}",
      );
      if (meta.archived || meta.repo.toLowerCase() !== repo.toLowerCase())
        throw Error("redirect");
      const commit = api(repo + "/commits/HEAD", "{sha:.sha}").sha;
      if (!/^[0-9a-f]{40}$/.test(commit))
        throw Error("Unsupported Git object format");
      rows.push({ ...meta, category, commit });
    } catch {
      console.log("unresolved", repo);
    }
writeFileSync("catalog/sources.yaml", stringify(rows));
console.log(rows.length, "pins");
