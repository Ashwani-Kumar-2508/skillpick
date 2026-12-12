import { classifyTier } from "../packages/pipeline/src/inclusion";
import { it, expect, vi, afterEach } from "vitest";
import { join, resolve } from "node:path";
import { existsSync, symlinkSync } from "node:fs";
import { execa } from "execa";
import { Store, atomic, read } from "../packages/core/src/store";
import { build } from "../packages/pipeline/src/build";
import { classify, inspect, Rejected } from "../packages/pipeline/src/security";
import { fake } from "./fixtures/home";
import { fixtures, body } from "./fixtures/catalog";
import { mock } from "./fixtures/mock";
import samples from "./fixtures/malicious/samples.json";
afterEach(() => {
  vi.restoreAllMocks();
});
function setup() {
  const f = fake();
  const skills = (
    [
      "caution",
      "standard",
      "link-only",
      "pack:security-research",
      "excluded",
    ] as const
  ).map((tier, i) => ({
    ...fixtures[i],
    tier,
    description: i < 3 ? "identical keyword" : "researchonly",
  }));
  atomic(
    join(f.root, "catalog.json"),
    JSON.stringify({ schema: 1, skills, core: [], tools: [] }),
  );
  return { ...f, skills };
}
it("ranks equal standard results before caution and returns link-only without fetching", async () => {
  const f = setup();
  try {
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(Error("offline"));
    const db = new Store(f.root, () => false);
    const { router } = await db.router();
    const reply = await router.find("identical keyword");
    expect(reply.results.map((x) => x.tier)).toEqual([
      "standard",
      "link-only",
      "caution",
    ]);
    expect(reply.results[2].warning).toBe("review before running scripts");
    expect(db.load(f.skills[0].id).warning).toBe(reply.results[2].warning);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    f.cleanup();
  }
});
it("gates cached, forced and direct access on current pack opt-in", async () => {
  const f = setup();
  try {
    let enabled = false;
    const db = new Store(f.root, () => enabled);
    const { router } = await db.router();
    const id = f.skills[3].id;
    expect(
      (await router.find("researchonly", { force: id })).results,
    ).toHaveLength(0);
    expect(() => db.skill(id)).toThrow();
    enabled = true;
    expect(
      (await router.find("researchonly", { force: id })).results[0].warning,
    ).toContain("review before running scripts");
    expect(db.load(id).tier).toBe("pack:security-research");
    expect(() => db.skill(f.skills[4].id)).toThrow();
    enabled = false;
    expect(
      (await router.find("researchonly", { force: id })).results,
    ).toHaveLength(0);
  } finally {
    f.cleanup();
  }
});
it("persists pack enable and disable across CLI processes", async () => {
  const f = setup();
  try {
    const run = async (...args: string[]) =>
      JSON.parse(
        (
          await execa(
            process.execPath,
            [resolve("dist/cli.js"), ...args, "--json"],
            { env: f.env, cwd: f.dir },
          )
        ).stdout,
      );
    expect((await run("pack", "enable", "security-research")).enabled).toBe(
      true,
    );
    expect((await run("search", "researchonly")).results[0].tier).toBe(
      "pack:security-research",
    );
    expect((await run("pack", "disable", "security-research")).enabled).toBe(
      false,
    );
    expect((await run("search", "researchonly")).results).toHaveLength(0);
  } finally {
    f.cleanup();
  }
}, 30000);
it("fetches only declared pinned files and verifies their size and digest", async () => {
  const f = setup();
  try {
    const db = new Store(f.root, () => false),
      s = f.skills[2];
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(body))
      .mockResolvedValueOnce(new Response(body.replace("F", "X")))
      .mockResolvedValueOnce(new Response(body + "!"))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(() => db.file(s, "SKILL.md")).toThrow();
    await expect(db.content(s.id, "other")).rejects.toThrow("Invalid pinned");
    expect(fetch).not.toHaveBeenCalled();
    expect(await db.loadSkill(s.id)).toMatchObject({
      license: "MIT",
      source: s.source,
      tier: "link-only",
      body,
    });
    expect(fetch).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/test/repo/" +
        s.source.commit +
        "/SKILL.md",
      expect.objectContaining({ credentials: "omit", redirect: "error" }),
    );
    for (const msg of ["Digest", "Size", "unavailable"])
      await expect(db.loadSkill(s.id)).rejects.toThrow(msg);
  } finally {
    f.cleanup();
  }
});
for (const [key, value] of Object.entries(samples))
  it("applies inclusion policy to " + key, () => {
    const findings = new Set<string>();
    const check = () => classify(value, "SKILL.md", findings);
    if (
      [
        "unpinned",
        "socket",
        "encoded",
        "credentials",
        "persistence",
        "destructive",
      ].includes(key)
    ) {
      check();
      expect(findings.has(key)).toBe(true);
      expect(
        classifyTier(
          {
            root: ".",
            repo: "fixture/markers",
            category: "named",
            license: "MIT",
            stars: 0,
            last: "today",
            commit: "0".repeat(40),
          },
          ".",
          "marker",
          undefined,
          [...findings],
          true,
        ).tier,
      ).toBe("caution");
    } else expect(check).toThrow(Rejected);
  });
it("separates outside persistence and credential theft from ambiguous mentions", () => {
  for (const marker of ["modify ~/.bashrc", "steal ~/.ssh"])
    expect(() => classify(marker, "x", new Set())).toThrow(Rejected);
  const clean = new Set<string>();
  classify("👩‍💻 中文 “café” npx demo@1.2.3", "x", clean);
  expect(clean.size).toBe(0);
});
it("flattens internal links and skips escaped links and invalid support files", () => {
  const f = fake();
  try {
    const dir = join(f.dir, "example");
    atomic(
      join(dir, "SKILL.md"),
      "---\nname: example\ndescription: valid: value\n---\ntext",
    );
    atomic(join(dir, "assets/file.txt"), "ok");
    atomic(join(dir, "bad.txt"), Buffer.from([255]));
    symlinkSync(join(dir, "assets"), join(dir, "alias"), "junction");
    symlinkSync(f.home, join(dir, "outside"), "junction");
    const result = inspect(dir, false);
    expect(result.targets.get("alias/file.txt")).toBe("assets/file.txt");
    expect(result.files.size).toBe(3);
    expect(result.meta.description).toBe("valid: value");
    expect(result.findings).toEqual(
      expect.arrayContaining(["skipped-link", "skipped-encoding"]),
    );
  } finally {
    f.cleanup();
  }
});
it("builds a short fixture with inherited and unclear licenses, collisions and a redacted rejection", async () => {
  const f = fake();
  try {
    const root = join(f.dir, "sources");
    const src = {
      root,
      repo: "owner/repo",
      category: "named",
      stars: 1,
      last: "today",
      license: "MIT",
      commit: "a".repeat(40),
    };
    for (const [path, content] of Object.entries({
      "a/unit": "plain",
      "b/unit": "different",
      risk: samples.unpinned,
      linked: "private-body",
      reject: samples.injection,
      "security-research": "audit control",
    }))
      atomic(
        join(root, path, "SKILL.md"),
        "---\nname: " +
          path.split("/").pop() +
          "\ndescription: sample\n---\n" +
          content,
      );
    atomic(join(root, "linked/LICENSE"), "Unclear");
    atomic(join(f.dir, "tools.yaml"), "[]");
    const report = await build(f.dir, [src], {
      count: 1200,
      allowShort: true,
      fixture: true,
      mode: "local",
      generate: async (d) => mock(d),
    });
    expect(report).toMatchObject({
      skills: 5,
      shortBuild: true,
      tiers: {
        standard: 2,
        caution: 1,
        "link-only": 1,
        "pack:security-research": 1,
      },
      excluded: { injection: 1 },
    });
    const out = join(f.dir, "build"),
      db = new Store(out, () => false);
    expect(db.skill("owner/repo/unit").license).toBe("MIT");
    expect(existsSync(join(out, "skills/owner/repo/linked"))).toBe(false);
    expect(read(join(out, "chunks.json"))).not.toContain("private-body");
    expect(read(join(out, "EXCLUSIONS_SAMPLE.md"))).toContain(
      "reject/SKILL.md | 5 | [redacted injection]",
    );
  } finally {
    f.cleanup();
  }
});

it("accepts international names and preserves repaired main files", () => {
  const f = fake();
  try {
    const dir = join(f.dir, "中文");
    atomic(
      join(dir, "SKILL.md"),
      Buffer.concat([
        Buffer.from("---\nname: 中文\ndescription: café\n---\n"),
        Buffer.from([255]),
      ]),
    );
    const result = inspect(dir, false);
    expect(result.meta.name).toBe("中文");
    expect(result.findings).toContain("encoding");
    expect(result.body).toContain("�");
  } finally {
    f.cleanup();
  }
});
it("keeps uncertain pack licenses linked even when the pack is enabled", async () => {
  const f = fake();
  try {
    const src = {
      root: f.root,
      repo: "owner/repo",
      category: "defense",
      stars: 1,
      last: "today",
      license: "Unknown",
      commit: "a".repeat(40),
    };
    expect(
      classifyTier(src, f.root, "incident-response", undefined, [], false),
    ).toMatchObject({ tier: "pack:security-research", link_only: true });
    expect(
      classifyTier(
        { ...src, license: "MIT", notice: "MIT", category: "named" },
        f.root,
        "sample",
        undefined,
        ["semgrep"],
        false,
      ),
    ).toMatchObject({ tier: "caution", link_only: false });
  } finally {
    f.cleanup();
  }
});
