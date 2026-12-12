import { expect, it, vi } from "vitest";
import { existsSync, readdirSync } from "node:fs";
import { dryRun } from "../packages/pipeline/src/fixture";
it("isolates 30 fixture inputs and stops at handoff without any network or generation", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(Error("no network"));
  let dir = "";
  try {
    const result = await dryRun((root) => {
      dir = root;
      expect(readdirSync(root)).toHaveLength(30);
    });
    expect(result).toMatchObject({
      fixtureSkills: 30,
      todo: 2,
      done: 0,
      invalid: 0,
      sources: { agent: 0, local: 0, template: 0 },
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(existsSync(dir)).toBe(false);
  } finally {
    fetch.mockRestore();
  }
});
