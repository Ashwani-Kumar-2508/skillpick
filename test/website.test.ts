import { expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { agents } from "../packages/core/src/schema";
import rows from "../site/examples.json";

it("ships only local assets and complete navigation for the Pages subpath", () => {
  const html = readFileSync("site/index.html", "utf8");
  const commands = html.match(/<pre><code>([\s\S]+?)<\/code><\/pre>/)?.[1];
  expect(commands?.split(/\r?\n/)).toEqual([
    "npm install -g @piyush01singh/skillpick@latest",
    "skillpick update",
    "skillpick doctor",
    'skillpick search "Create a GitHub Actions workflow for CI and CD"',
  ]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (url.startsWith("#"))
      expect(html).toContain('id="' + url.slice(1) + '"');
    else if (!url.startsWith("https://"))
      expect(existsSync("site/" + url)).toBe(true);
  }
  for (const id of agents) expect(html).toContain('value="' + id + '"');
  expect(existsSync("site/social.png")).toBe(true);
});
it("keeps the recorded sample set distinct from live inference", () => {
  expect(new Set(rows.map((row) => row.query)).size).toBe(8);
  for (const row of rows) {
    expect(row.engine).toBe("hybrid");
    expect(row.results.length).toBeLessThanOrEqual(3);
    row.results.forEach((result, i) => {
      expect(result.order).toBe(i + 1);
      expect(result.why).toBeTruthy();
      expect(result).not.toHaveProperty("body");
    });
  }
});
