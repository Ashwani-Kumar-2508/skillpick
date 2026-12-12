import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parse } from "yaml";
import { read, atomic } from "../packages/core/src/store";
import { sha } from "../packages/core/src/router";
import {
  assets,
  ensureFiles,
  prepareModels,
} from "../packages/pipeline/src/model-cache";
import { loadSources } from "../packages/pipeline/src/sources";
import { productionPreflight } from "../packages/pipeline/src/preflight";
import { build } from "../packages/pipeline/src/build";
let dir: string;
const path = () => join(dir, "sources.yaml");
const hash = "abc0".repeat(10);
const row = (repo: string, ref = "main") =>
  "- repo: " +
  repo +
  "\r\n  owner: 12\r\n  category: vendor\r\n  license: MIT\r\n  commit: " +
  ref +
  " # keep\r\n";
const metadata = (repo: string) => ({
  full_name: repo,
  owner: { id: 12 },
  license: { spdx_id: "MIT" },
  archived: false,
  private: false,
  stargazers_count: 3,
  created_at: "2022-06-01",
});
const lookup = async (repo: string) => ({ info: metadata(repo), sha: hash });
const model = () => ({
  embed: async () => {
    const v = new Float32Array(384);
    v[0] = 1;
    return v;
  },
  rank: async () => 0.5,
  close: vi.fn(async () => {}),
});
const testAsset = {
  url: "https://huggingface.co/example/resolve/test/config.json",
  path: "sample/config.json",
  hash: sha("verified"),
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "production-check-"));
  vi.stubEnv("GITHUB_TOKEN", "synthetic");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});
it("pins all eight files to exact revisions and sha256 digests", () => {
  expect(assets).toHaveLength(8);
  for (const item of assets) {
    expect(item.url).toMatch(
      /^https:\/\/huggingface.co\/Xenova\/[^/]+\/resolve\/[a-f0-9]{40}\//,
    );
    expect(item.hash).toMatch(/^[0-9a-f]{64}$/);
  }
});
it("downloads once, verifies cache hits and repairs corruption", async () => {
  const get = vi.fn(async () => new Response("verified"));
  await ensureFiles(dir, [testAsset], get);
  await ensureFiles(dir, [testAsset], get);
  expect(get).toHaveBeenCalledOnce();
  atomic(join(dir, testAsset.path), "bad");
  await ensureFiles(dir, [testAsset], get);
  expect(get).toHaveBeenCalledTimes(2);
  expect(read(join(dir, testAsset.path))).toBe("verified");
});
it.each(["corrupt", "network", "http"])(
  "aborts on %s downloads without publishing invalid cache data",
  async (kind) => {
    const get = async () => {
      if (kind === "network") throw Error("offline");
      return new Response("invalid", { status: kind === "http" ? 503 : 200 });
    };
    await expect(ensureFiles(dir, [testAsset], get)).rejects.toThrow(
      /network.*proxy.*disk/,
    );
    expect(existsSync(join(dir, testAsset.path))).toBe(false);
  },
);
it("refuses an unusable model or invalid inference", async () => {
  await expect(
    prepareModels(
      dir,
      async () => undefined,
      async () => {},
    ),
  ).rejects.toThrow("ONNX");
  const m = model();
  m.rank = async () => NaN;
  await expect(
    prepareModels(
      dir,
      async () => m,
      async () => {},
    ),
  ).rejects.toThrow("inference");
  expect(m.close).toHaveBeenCalledOnce();
});
it("rejects production builds without explicit keyword-only consent", async () => {
  await expect(build(dir, [], { count: 1200 })).rejects.toThrow(
    "--keyword-only",
  );
  await expect(
    build(dir, [], { count: 1200, keywordOnly: true }),
  ).resolves.toMatchObject({
    shortfall: expect.stringContaining("Eligible 0 of 1200"),
  });
});
it.each(["feature/v2", "v2.3.4", "ab12cd3", "0123456"])(
  "resolves %s using authenticated GitHub and preserves YAML comments",
  async (ref) => {
    const original = "# preserved\r\n" + row("example/tools", ref);
    atomic(path(), original);
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json(metadata("example/tools")))
      .mockResolvedValueOnce(new Response(hash));
    const pins = await loadSources(dir);
    expect(pins[0].commit).toBe(hash);
    expect(fetch.mock.calls[1][0]).toBe(
      "https://api.github.com/repos/example/tools/commits/" +
        encodeURIComponent(ref),
    );
    expect(fetch.mock.calls[1][1]?.headers).toMatchObject({
      Authorization: "Bearer synthetic",
      Accept: "application/vnd.github.sha",
    });
    expect(read(path())).toBe(
      original.replace("commit: " + ref, 'commit: "' + hash + '"'),
    );
    const snapshot = read(path());
    await loadSources(dir, lookup);
    expect(read(path())).toBe(snapshot);
  },
);
it("skips deleted, private, malformed and SHA-256 entries while preserving good pins", async () => {
  atomic(
    path(),
    row("a/deleted") +
      row("a/private") +
      row("a/broken").replace("owner: 12", "owner: bad") +
      row("a/long", "a".repeat(64)) +
      row("a/valid"),
  );
  const warn = vi.fn();
  const pins = await loadSources(
    dir,
    async (repo) => {
      if (repo.endsWith("deleted")) throw Error("404");
      return {
        info: { ...metadata(repo), private: repo.endsWith("private") },
        sha: hash,
      };
    },
    warn,
  );
  expect(pins.map((p) => p.repo)).toEqual(["a/valid"]);
  expect(warn).toHaveBeenCalledTimes(4);
  for (const [message] of warn.mock.calls) {
    expect(message).toMatch(/sources.yaml \[a\//);
    expect(message).not.toMatch(/ZodError|validation.*regex/);
  }
  expect(parse(read(path()))[3].commit).toHaveLength(64);
});
it("never fabricates a SHA when GitHub returns a 64-character ID", async () => {
  atomic(path(), row("example/unsupported"));
  const warn = vi.fn();
  await expect(
    loadSources(
      dir,
      async (repo) => ({ info: metadata(repo), sha: "a".repeat(64) }),
      warn,
    ),
  ).rejects.toThrow("no eligible");
  expect(warn.mock.calls[0][0]).toMatch(
    /sources.yaml.*example\/unsupported.*40-character/,
  );
  expect(parse(read(path()))[0].commit).toBe("main");
});
it("preserves the original file on a token failure", async () => {
  const before = row("a/first") + row("a/second");
  atomic(path(), before);
  await expect(
    loadSources(dir, async (repo) => {
      if (repo.endsWith("second")) throw Error("GITHUB_TOKEN rejected");
      return lookup(repo);
    }),
  ).rejects.toThrow(/sources.yaml.*second.*GITHUB_TOKEN/);
  expect(read(path())).toBe(before);
});
it("gives source file, repository and line for invalid YAML", async () => {
  atomic(path(), row("a/bad") + "  broken: [");
  await expect(loadSources(dir, lookup)).rejects.toThrow(
    /sources.yaml.*a\/bad.*line/,
  );
});
it("keeps only full SHA-1 pins in the checked-in list", () => {
  const pins = parse(read("catalog/sources.yaml"));
  for (const p of pins) expect(p.commit, p.repo).toMatch(/^[0-9a-f]{40}$/);
});
function checks() {
  const m = model();
  return {
    m,
    probe: vi.fn(() => true),
    available: vi.fn(() => 2 ** 33),
    prepare: vi.fn(async () => m),
    sources: vi.fn(async () => [
      {
        repo: "example/skill",
        commit: hash,
        owner: 12,
        license: "MIT",
        category: "named",
        stars: 3,
      },
    ]),
    log: vi.fn(),
  };
}
it("stops before scanners when the token is absent", async () => {
  vi.stubEnv("GITHUB_TOKEN", " ");
  const c = checks();
  await expect(productionPreflight(dir, false, c)).rejects.toThrow(
    "GITHUB_TOKEN",
  );
  expect(c.probe).not.toHaveBeenCalled();
});
it("stops at the first missing scanner", async () => {
  const c = checks();
  c.probe.mockReturnValue(false);
  await expect(productionPreflight(dir, false, c)).rejects.toThrow("Semgrep");
  expect(c.probe).toHaveBeenCalledOnce();
  expect(c.available).not.toHaveBeenCalled();
});
it("stops on insufficient space before downloading", async () => {
  const c = checks();
  c.available.mockReturnValue(0);
  await expect(productionPreflight(dir, false, c)).rejects.toThrow(
    "Disk space",
  );
  expect(c.prepare).not.toHaveBeenCalled();
});
it("does not fall back on model failure", async () => {
  const c = checks();
  c.prepare.mockRejectedValue(Error("network"));
  await expect(productionPreflight(dir, false, c)).rejects.toThrow("network");
  expect(c.sources).not.toHaveBeenCalled();
});
it("checks models by default and skips only with explicit opt-out", async () => {
  const c = checks();
  expect((await productionPreflight(dir, false, c)).model).toBe(c.m);
  expect((await productionPreflight(dir, true, c)).model).toBeUndefined();
  expect(c.prepare).toHaveBeenCalledOnce();
  expect(c.sources).toHaveBeenCalledTimes(2);
  expect(c.log.mock.calls.flat().join(" ")).toMatch(
    /GITHUB_TOKEN.*semgrep.*gitleaks.*Disk.*models.*sources.yaml.*SKIP/,
  );
});
it("closes the verified models on invalid sources", async () => {
  const c = checks();
  c.sources.mockRejectedValue(Error("no eligible sources"));
  await expect(productionPreflight(dir, false, c)).rejects.toThrow(
    "no eligible",
  );
  expect(c.m.close).toHaveBeenCalledOnce();
});
