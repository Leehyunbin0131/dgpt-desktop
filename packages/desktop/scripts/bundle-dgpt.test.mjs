import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bundleDgptIntoResources, resolveResourcesDir } from "./bundle-dgpt.js";

const TARGETS = { darwin: "darwin-arm64", linux: "linux-arm64", win32: "windows-arm64" };

let root;
let stageRoot;
let appOutDir;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "bundle dgpt "));
  stageRoot = path.join(root, "vendor");
  appOutDir = path.join(root, "app out");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

function writeStage(platform, { version = "v2.0.0", sha256 = "a".repeat(64) } = {}) {
  const target = TARGETS[platform];
  const stageDir = path.join(stageRoot, target);
  const windows = platform === "win32";
  const asset = `dgpt-${target}.${windows ? "zip" : "tar.gz"}`;
  const payload = {
    [windows ? "dgpt.exe" : "dgpt"]:
      '#!/bin/sh\necho "$(cd "$(dirname "$0")" && pwd)"\nprintf "<%s>\\n" "$@"\nexit 7\n',
    "package.json": JSON.stringify({ version: version.replace(/^v/, "") }),
    LICENSE: "Blue Oak",
    "LICENSE-MIT": "MIT",
    "theme/dark.json": "{}",
  };
  const files = {};
  for (const [name, content] of Object.entries(payload)) {
    fs.mkdirSync(path.dirname(path.join(stageDir, name)), { recursive: true });
    fs.writeFileSync(path.join(stageDir, name), content);
    files[name] = createHash("sha256").update(content).digest("hex");
  }
  fs.writeFileSync(
    path.join(stageDir, ".dgpt-stage.json"),
    JSON.stringify({
      version,
      target,
      asset,
      sha256,
      repo: "Leehyunbin0131/dgpt-cli",
      files,
    }),
  );
}

function bundle(platform, options) {
  return bundleDgptIntoResources({
    appOutDir,
    platform,
    arch: "arm64",
    stageRoot,
    env: { DGPT_AUTO_STAGE: "0" },
    ...options,
  });
}

describe("bundleDgptIntoResources", () => {
  test.each([
    ["darwin", ["DGPT for Desktop.app", "Contents", "Resources"], "dgpt", "dgpt"],
    ["linux", ["resources"], "dgpt", "dgpt"],
    ["win32", ["resources"], "dgpt.exe", "dgpt.cmd"],
  ])("fills the %s resources", async (platform, resources, executable, shim) => {
    writeStage(platform);
    const resourcesDir = path.join(appOutDir, ...resources);
    expect(resolveResourcesDir(appOutDir, platform)).toBe(resourcesDir);

    const stale = path.join(resourcesDir, "dgpt", "stale");
    fs.mkdirSync(path.dirname(stale), { recursive: true });
    fs.writeFileSync(stale, "from an earlier pack");
    await bundle(platform);

    expect(fs.readdirSync(path.join(resourcesDir, "dgpt")).sort()).toEqual(
      [executable, "package.json", "LICENSE", "LICENSE-MIT", "theme"].sort(),
    );
    expect(fs.existsSync(path.join(resourcesDir, "dgpt", "theme", "dark.json"))).toBe(true);
    expect(fs.readFileSync(path.join(resourcesDir, "LICENSE-dgpt"), "utf8")).toBe("Blue Oak");
    expect(fs.readFileSync(path.join(resourcesDir, "LICENSE-dgpt-pi-MIT"), "utf8")).toBe("MIT");
    expect(fs.readdirSync(path.join(resourcesDir, "bin"))).toEqual([shim]);
  });

  test("writes a Windows shim that finds dgpt.exe next to bin", async () => {
    writeStage("win32");
    await bundle("win32");
    const shim = fs.readFileSync(path.join(appOutDir, "resources", "bin", "dgpt.cmd"), "utf8");
    expect(shim.split("\r\n")).toContain('"%~dp0..\\dgpt\\dgpt.exe" %*');
  });

  test.skipIf(process.platform === "win32")(
    "runs dgpt through the POSIX shim, directly and through a link",
    async () => {
      writeStage("linux");
      await bundle("linux");
      const resourcesDir = path.join(appOutDir, "resources");
      const shim = path.join(resourcesDir, "bin", "dgpt");
      const link = path.join(root, "linked dgpt");
      fs.symlinkSync(path.relative(root, shim), link);
      expect(fs.statSync(shim).mode & 0o777).toBe(0o755);

      for (const command of [shim, link]) {
        const result = spawnSync(command, ["two words", "$HOME", ""], { encoding: "utf8" });
        expect(result.stderr).toBe("");
        expect(result.status).toBe(7);
        expect(result.stdout.trimEnd().split("\n")).toEqual([
          fs.realpathSync(path.join(resourcesDir, "dgpt")),
          "<two words>",
          "<$HOME>",
          "<>",
        ]);
      }
    },
  );

  test("skips when DGPT_SKIP_BUNDLE=1", async () => {
    expect(await bundle("linux", { env: { DGPT_SKIP_BUNDLE: "1" } })).toEqual({ skipped: true });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("DGPT_SKIP_BUNDLE=1"));
    expect(fs.existsSync(appOutDir)).toBe(false);
  });

  test("names the stage command when auto staging is off", async () => {
    const command = "npm run stage:dgpt --workspace=@getpaseo/desktop";
    await expect(bundle("linux")).rejects.toThrow(command);
    writeStage("linux", { version: "v1.0.0" });
    await expect(bundle("linux")).rejects.toThrow(command);
  });

  test("stages a missing or outdated target for the packaged platform", async () => {
    writeStage("win32", { version: "v1.0.0" });
    const stageFn = vi.fn(async () => writeStage("win32"));
    await bundle("win32", { env: {}, stageFn });
    expect(stageFn).toHaveBeenCalledWith(
      expect.objectContaining({ platform: "win32", arch: "arm64", version: "v2.0.0", stageRoot }),
    );
    expect(fs.existsSync(path.join(appOutDir, "resources", "dgpt", "dgpt.exe"))).toBe(true);
  });

  test("fails when staging leaves nothing usable", async () => {
    await expect(bundle("linux", { env: {}, stageFn: async () => {} })).rejects.toThrow(
      "left no usable files",
    );
  });

  test("rejects an unverified local stage unless DGPT_ALLOW_UNVERIFIED_STAGE=1", async () => {
    writeStage("linux", { sha256: null });
    await expect(bundle("linux")).rejects.toThrow("DGPT_ALLOW_UNVERIFIED_STAGE=1");

    // With auto-staging enabled, an unverified stage is replaced by staging a verified release.
    const stageFn = vi.fn(async () => writeStage("linux"));
    await bundle("linux", { env: {}, stageFn });
    expect(stageFn).toHaveBeenCalledTimes(1);

    // Explicit opt-in bundles the unverified local build with a warning.
    writeStage("linux", { sha256: null });
    await bundle("linux", {
      env: { DGPT_AUTO_STAGE: "0", DGPT_ALLOW_UNVERIFIED_STAGE: "1" },
    });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("unverified local dgpt"));
  });

  test("rejects a tampered staged executable when auto staging is off and restages when on", async () => {
    writeStage("linux");
    fs.writeFileSync(path.join(stageRoot, "linux-arm64", "dgpt"), "tampered");
    await expect(bundle("linux")).rejects.toThrow("failed integrity verification");

    const stageFn = vi.fn(async () => writeStage("linux"));
    await bundle("linux", { env: {}, stageFn });
    expect(stageFn).toHaveBeenCalledTimes(1);
    expect(fs.readFileSync(path.join(appOutDir, "resources", "dgpt", "dgpt"), "utf8")).not.toBe(
      "tampered",
    );
  });
});
