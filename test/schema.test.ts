import { it, expect } from "vitest";
import { id, front, license, lock } from "../packages/core/src/schema";
it("rejects unsafe records", () => {
  for (const name of ["-bad", "bad--name", "a".repeat(65), "Bad"])
    expect(front.safeParse({ name, description: "a" }).success).toBe(false);
  expect(id.safeParse("../b/c").success).toBe(false);
  expect(license.safeParse("unknown").success).toBe(false);
  expect(lock.parse({}).blocked).toEqual([]);
});
