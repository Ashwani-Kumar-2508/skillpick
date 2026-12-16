// Deterministic skill sample for authoring a frozen evaluation set.
// Usage: tsx scripts/sample-eval.ts <outdir> <offset> <count>
// Skills are ordered by sha256("fresh-eval-v1/" + id); each frozen version
// takes a new, non-overlapping window so versions cover different skills.
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
const [out, offset, count] = process.argv.slice(2);
const vis = new Store(resolve("catalog/build"), () => false).visible();
const h = (s: string) =>
  createHash("sha256").update("fresh-eval-v1/" + s).digest("hex");
const pick = [...vis]
  .sort((a, b) => h(a.id).localeCompare(h(b.id)))
  .slice(+offset, +offset + +count)
  .map((s) => ({ id: s.id, name: s.name, description: s.description.slice(0, 400) }));
const per = Math.ceil(pick.length / 4);
for (let k = 0; k < 4; k++)
  writeFileSync(out + "/skills-" + k + ".json", JSON.stringify(pick.slice(k * per, (k + 1) * per), null, 1));
const web = vis
  .filter((s) => /\b(web|website|frontend|front-end|landing|ui|ux|css|react|next\.?js|seo|stripe|ecommerce|e-commerce|shopify|vercel|deploy|accessib|wcag|tailwind|design)\b/i.test(s.name + " " + s.description))
  .map((s) => ({ id: s.id, name: s.name, description: s.description.slice(0, 220) }));
writeFileSync(out + "/web-skills.json", JSON.stringify(web, null, 1));
console.log(pick.length, web.length);
