import { it, expect } from "vitest";
import { fixtures } from "./fixtures/catalog";
import { AdaptiveIndex } from "../packages/core/src/adaptive";

it("extracts task phrases and exclusions from local content while keeping linked bodies private", () => {
  const skills = fixtures
    .slice(0, 2)
    .map((s, i) => ({
      ...s,
      name: "river-tools",
      description: "Process watershed boundaries.",
      link_only: !!i,
      chunk_ids: [String(i * 2), String(i * 2 + 1)],
    }));
  const body =
    "## When to use\n- Reconcile conflicting watershed boundaries\n## Do not use\n- Export historical maps\n## Raster alignment\n```sh\n# Hidden example code\n```";
  const chunks = skills.flatMap((s) => [
    { id: s.id, text: s.description },
    { id: s.id, text: body },
  ]);
  const index = new AdaptiveIndex(skills, chunks);
  expect(index.profiles.get(skills[0].id)?.triggers).toContain(
    "Reconcile conflicting watershed boundaries",
  );
  expect(index.profiles.get(skills[0].id)?.anti_triggers).toContain(
    "Export historical maps",
  );
  expect(JSON.stringify(index.profiles.get(skills[0].id))).not.toContain(
    "Hidden example",
  );
  expect(JSON.stringify(index.profiles.get(skills[1].id))).not.toContain(
    "conflicting",
  );
});
