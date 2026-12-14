import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { fake } from "./fixtures/home";
import { fetchPreviewModels } from "../packages/cli/src/preview-models-download";
import { sha } from "../packages/core/src/router";
import { atomic } from "../packages/core/src/store";
import { release, verifyPreviewPins } from "../packages/cli/src/update";
import { version } from "../package.json";
vi.mock("../packages/cli/src/preview-models.json", () => ({
  default: [
    {
      path: "models/test",
      bytes: 3,
      url: "https://example.org/pinned",
      sha256:
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    },
  ],
}));

it("downloads the matching tag and refuses corrupt or oversized model files", async () => {
  expect(release).toBe(
    "https://github.com/Piyush01singh/skillpick/releases/download/v" +
      version +
      "/",
  );
  const f = fake();
  try {
    const model = join(f.dir, "models/test");
    const get = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("bad"))
      .mockResolvedValueOnce(new Response("long"))
      .mockResolvedValueOnce(new Response("abc"));
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 2; i++) {
      await fetchPreviewModels(f.dir);
      expect(existsSync(model)).toBe(false);
    }
    expect(warn).toHaveBeenCalledTimes(2);
    await fetchPreviewModels(f.dir);
    expect(readFileSync(model, "utf8")).toBe("abc");
    await fetchPreviewModels(f.dir);
    expect(get).toHaveBeenCalledTimes(3);
  } finally {
    vi.restoreAllMocks();
    f.cleanup();
  }
});

it("rejects either file when a verified preview is replaced", () => {
  const f = fake();
  try {
    const pins = join(f.dir, "pins.json");
    atomic(
      pins,
      JSON.stringify({
        "manifest.json": sha("body"),
        "manifest.sig": sha("sig"),
      }),
    );
    for (const name of ["manifest.json", "manifest.sig"]) {
      atomic(join(f.dir, "manifest.json"), "body");
      atomic(join(f.dir, "manifest.sig"), "sig");
      expect(() => verifyPreviewPins(f.dir, pins)).not.toThrow();
      atomic(join(f.dir, name), "changed");
      expect(() => verifyPreviewPins(f.dir, pins)).toThrow(/does not match/);
    }
  } finally {
    f.cleanup();
  }
});
