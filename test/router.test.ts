import { it, expect } from "vitest";
import fc from "fast-check";
import { Router, rrf, cosine, stack } from "../packages/core/src/router";
import { fixtures as f } from "./fixtures/catalog";
it("deterministic and cached", async () => {
  await fc.assert(
    fc.asyncProperty(fc.integer({ min: 0, max: 29 }), async (n) => {
      const r = new Router(f),
        q = "keyword" + n;
      expect((await r.find(q)).results[0].id).toBe(f[n].id);
      expect((await r.find(q.toUpperCase())).engine).toBe("cache");
      expect(await r.find(q, { stack: [] })).toEqual(
        await new Router(f).find(q, { stack: [] }),
      );
    }),
    { numRuns: 20 },
  );
});
it("filters and chains", async () => {
  const a = { ...f[0], next: [f[2].id] },
    b = { ...f[1], family: a.family },
    d = { ...f[3], conflicts_with: [a.id] };
  const r = new Router([a, b, f[2], d]);
  expect((await r.find("fixture")).results.map((x) => x.id)).toEqual([
    a.id,
    f[2].id,
  ]);
  expect(
    (await r.find("fixture", { blocked: [f[2].id], pinned: [a.id, d.id] }))
      .results,
  ).toHaveLength(1);
  for (const c of [{ force: "missing" }, { blocked: [a.id] }])
    expect((await r.find("keyword0", c)).results).toEqual([]);
  const restricted = new Router([
    { ...a, compat: { ...a.compat, codex: "no" }, has_scripts: true },
  ]);
  for (const c of [{ bash: false }, { agent: "codex" as const, force: a.id }])
    expect((await restricted.find("fixture", c)).results).toEqual([]);
});
it("limits, negatives and fusion", async () => {
  const r = new Router(f);
  for (const q of ["", "zzz", "你好", "a ".repeat(9000)])
    expect((await r.find(q)).results).toEqual([]);
  expect(rrf(["a", "b"], ["b"])).toEqual(["b", "a"]);
  expect(cosine(Float32Array.of(2), Float32Array.of(4))).toBe(1);
  expect(stack("bad\0")).toEqual([]);
  expect(stack(".")).toContain("minisearch");
  const v = new Float32Array(384).fill(1);
  const hybrid = new Router(
    [f[0]],
    undefined,
    { embed: async () => v, rank: async () => 1, close: async () => {} },
    v,
  );
  expect((await hybrid.find("keyword0")).engine).toBe("hybrid");
});
