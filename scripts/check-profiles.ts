import { packPostings } from "../packages/core/src/postings";
import { resolve } from "node:path";
import { Store } from "../packages/core/src/store";
import { loadIndex } from "../packages/core/src/load-index";
import { skill } from "../packages/core/src/schema";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { sha } from "../packages/core/src/router";
const root = resolve("catalog/build");
const db = new Store(root, () => false);
const manifest = JSON.parse(
  readFileSync(resolve(root, "manifest.json"), "utf8"),
);
const digest = manifest.files.find(
  (f: { path: string }) => f.path === "chunks.json",
)?.sha256;
assert.ok(digest);
const { profiles, intents } = await loadIndex(
  resolve("dist"),
  db.data.skills,
  resolve(root, "chunks.json"),
  digest,
);
const rows = db.data.skills.map((s) => {
  const profile = profiles.get(s.id);
  assert.ok(profile);
  skill.parse({ ...s, ...profile });
  return { id: s.id, ...profile };
});
assert.equal(rows.length, profiles.size);
const counts = {
  catalog: sha(readFileSync(resolve(root, "catalog.json"))),
  skills: rows.length,
  learnedIntents: intents?.size ?? 0,
  triggers: rows.filter((s) => s.triggers.length).length,
  capabilities: rows.filter((s) => s.routing.capabilities.length).length,
  concepts: rows.filter((s) => s.routing.concepts.length).length,
  examples: rows.filter((s) => s.routing.examples.length).length,
  exclusions: rows.filter((s) => s.anti_triggers.length).length,
};
console.log(counts);
assert.equal(counts.triggers, counts.skills);

assert.equal(
  counts.learnedIntents,
  counts.skills,
  "Missing or outdated intent profiles. Run pnpm train:intents and rebuild.",
);

// Rebuild from the actual catalog to catch stale extractors or weights.
assert.ok(
  readFileSync(resolve("dist/postings.bin")).equals(
    packPostings(db.data.skills, readFileSync(resolve(root, "chunks.json"))),
  ),
  "Outdated passage or capability index. Rebuild the profiles.",
);
