import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { checkout } from "../packages/pipeline/src/checkout";
it("compares pinned objects, tolerates CRLF and replaces modified checkouts", () => {
  const dir = mkdtempSync(join(tmpdir(), "pin-"));
  try {
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-C", dir, "-c", "core.hooksPath=/dev/null", ...args],
        { encoding: "utf8" },
      ).trim();
    git("init", "-q");
    writeFileSync(join(dir, "example"), "one\ntwo\n");
    git("add", "example");
    git(
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "--no-gpg-sign",
      "-qm",
      "fixture",
    );
    const pin = git("rev-parse", "HEAD");
    const get = () => checkout(join(dir, "cache"), "test/repo", pin, dir).root;
    const root = get(),
      file = join(root, "example");
    expect(git("-C", root, "config", "--local", "core.autocrlf")).toBe("false");
    const marker = join(root, ".git", "marker");
    writeFileSync(marker, "");
    writeFileSync(file, "one\r\ntwo\r\n");
    get();
    expect(existsSync(marker)).toBe(true);
    writeFileSync(file, "changed");
    get();
    expect(readFileSync(file, "utf8")).toBe("one\ntwo\n");
    expect(existsSync(marker)).toBe(false);
    rmSync(file);
    get();
    expect(existsSync(file)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
