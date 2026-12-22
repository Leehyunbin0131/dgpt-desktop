import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  assertSafeEntryPath,
  parseSha256Sums,
  readValidStage,
  resolveDgptRelease,
  resolveDgptTarget,
  stageDgpt,
} from "./stage-dgpt.mjs";

const JSZip = createRequire(createRequire(import.meta.url).resolve("unzip-crx-3"))("jszip");

const PAYLOAD = {
  "package.json": '{"name":"dgpt-cli","version":"2.0.0"}',
  LICENSE: "Blue Oak",
  "LICENSE-MIT": "MIT",
  "photon_rs_bg.wasm": "wasm",
  "theme/dark.json": "{}",
};

let root;
let stageRoot;
let cacheRoot;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "stage dgpt "));
  stageRoot = path.join(root, "vendor", "dgpt");
  cacheRoot = path.join(root, "cache");
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

// Hand-written ustar entries, so that tests can hold paths and types a tar library refuses.
function tarEntry({ name, content = "", type = "0", linkname = "", mode = "0000644" }) {
  const header = Buffer.alloc(512);
  header.write(name, 0);
  header.write(`${mode}\0`, 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  header.write(`${Buffer.byteLength(content).toString(8).padStart(11, "0")}\0`, 124);
  header.write("00000000000\0", 136);
  header.write("        ", 148);
  header.write(type, 156);
  header.write(linkname, 157);
  header.write("ustar\x0000", 257);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148);
  const body = Buffer.alloc(Math.ceil(Buffer.byteLength(content) / 512) * 512);
  body.write(content);
  return Buffer.concat([header, body]);
}

function tarball(entries) {
  return gzipSync(Buffer.concat([...entries.map(tarEntry), Buffer.alloc(1024)]));
}

function posixArchive(files = { dgpt: "binary", ...PAYLOAD }, extra = []) {
  const entries = Object.entries(files).map(([name, content]) => ({
    name: `dgpt/${name}`,
    content,
  }));
  return tarball([{ name: "dgpt/", type: "5", mode: "0000755" }, ...entries, ...extra]);
}

function zipArchive(files = { "dgpt.exe": "binary", ...PAYLOAD }) {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "nodebuffer" });
}

function releaseServer(asset, archive, sums = `${sha256(archive)}  ${asset}\n`) {
  return vi.fn(async (url) => new Response(url.endsWith("/SHA256SUMS") ? sums : archive));
}

function stage(options) {
  return stageDgpt({
    platform: "linux",
    arch: "x64",
    stageRoot,
    cacheRoot,
    env: {},
    fetchFn: () => {
      throw new Error("unexpected network access");
    },
    ...options,
  });
}

function stageArchive(archive) {
  return stage({ fetchFn: releaseServer("dgpt-linux-x64.tar.gz", archive) });
}

function writeFiles(directory, files) {
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
    fs.writeFileSync(path.join(directory, name), content);
  }
}

describe("release selection", () => {
  test.each([
    ["darwin", "arm64", "darwin-arm64", "dgpt-darwin-arm64.tar.gz", "dgpt", "tar.gz"],
    ["linux", "x64", "linux-x64", "dgpt-linux-x64.tar.gz", "dgpt", "tar.gz"],
    ["win32", "x64", "windows-x64", "dgpt-windows-x64.zip", "dgpt.exe", "zip"],
    ["windows", "arm64", "windows-arm64", "dgpt-windows-arm64.zip", "dgpt.exe", "zip"],
  ])("maps %s-%s", (platform, arch, target, asset, executableName, archiveKind) => {
    expect(resolveDgptTarget(platform, arch)).toEqual({
      target,
      asset,
      executableName,
      archiveKind,
    });
  });

  test.each([
    ["freebsd", "x64"],
    ["linux", "ia32"],
    ["darwin", "universal"],
    ["constructor", "x64"],
  ])("rejects %s-%s", (platform, arch) => {
    expect(() => resolveDgptTarget(platform, arch)).toThrow(`no release for ${platform}-${arch}`);
  });

  test("takes the version and repo from arguments, then env, then defaults", () => {
    const env = { DGPT_CLI_VERSION: "2.1.0", DGPT_CLI_REPO: "someone/fork" };
    expect(resolveDgptRelease({ env: {} })).toEqual({
      version: "v2.0.0",
      repo: "Leehyunbin0131/dgpt-cli",
    });
    expect(resolveDgptRelease({ env })).toEqual({ version: "v2.1.0", repo: "someone/fork" });
    expect(resolveDgptRelease({ env, version: "v3.0.0" }).version).toBe("v3.0.0");
  });

  test("rejects versions and repos that would escape their directory", () => {
    expect(() => resolveDgptRelease({ version: "../../x", env: {} })).toThrow(
      "Invalid dgpt version",
    );
    expect(() => resolveDgptRelease({ repo: "a/..", env: {} })).toThrow("Invalid dgpt repository");
  });
});

describe("parseSha256Sums", () => {
  const hash = "a".repeat(64);

  test("reads entries, including an identical duplicate", () => {
    const sums = parseSha256Sums(`${hash}  a.zip\r\n${hash}  a.zip\n${hash}  b.zip\n`);
    expect([...sums]).toEqual([
      ["a.zip", hash],
      ["b.zip", hash],
    ]);
  });

  test.each([
    ["a short hash", "abc  a.zip"],
    ["a single space", `${hash} a.zip`],
    ["a path", `${hash}  ../a.zip`],
    ["an HTML error page", "<html></html>"],
  ])("rejects %s", (_label, text) => {
    expect(() => parseSha256Sums(text)).toThrow("Malformed SHA256SUMS line");
  });

  test("rejects conflicting duplicates", () => {
    expect(() => parseSha256Sums(`${hash}  a.zip\n${"b".repeat(64)}  a.zip\n`)).toThrow(
      "conflicting entries for a.zip",
    );
  });
});

describe("stageDgpt from a release", () => {
  test("unwraps the dgpt/ directory of a POSIX archive", async () => {
    const archive = posixArchive();
    const fetchFn = releaseServer("dgpt-linux-x64.tar.gz", archive);
    const { stageDir, marker, skipped } = await stage({ fetchFn });

    expect(skipped).toBe(false);
    expect(stageDir).toBe(path.join(stageRoot, "linux-x64"));
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("binary");
    expect(fs.readFileSync(path.join(stageDir, "theme", "dark.json"), "utf8")).toBe("{}");
    expect(marker).toEqual({
      version: "v2.0.0",
      target: "linux-x64",
      asset: "dgpt-linux-x64.tar.gz",
      sha256: sha256(archive),
      repo: "Leehyunbin0131/dgpt-cli",
      files: Object.fromEntries(
        Object.entries({ dgpt: "binary", ...PAYLOAD })
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, content]) => [name, sha256(Buffer.from(content))]),
      ),
    });
    expect(JSON.parse(fs.readFileSync(path.join(stageDir, ".dgpt-stage.json"), "utf8"))).toEqual(
      marker,
    );
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([
      "https://github.com/Leehyunbin0131/dgpt-cli/releases/download/v2.0.0/SHA256SUMS",
      "https://github.com/Leehyunbin0131/dgpt-cli/releases/download/v2.0.0/dgpt-linux-x64.tar.gz",
    ]);
    expect(fs.readdirSync(stageRoot)).toEqual(["linux-x64"]);
  });

  test.skipIf(process.platform === "win32")("makes the POSIX executable runnable", async () => {
    const { stageDir } = await stageArchive(posixArchive());
    expect(fs.statSync(path.join(stageDir, "dgpt")).mode & 0o777).toBe(0o755);
  });

  test("keeps the root layout of a Windows archive", async () => {
    const fetchFn = releaseServer("dgpt-windows-x64.zip", await zipArchive());
    const { stageDir } = await stage({ platform: "win32", fetchFn });
    expect(stageDir).toBe(path.join(stageRoot, "windows-x64"));
    expect(fs.readFileSync(path.join(stageDir, "dgpt.exe"), "utf8")).toBe("binary");
    expect(fs.readFileSync(path.join(stageDir, "theme", "dark.json"), "utf8")).toBe("{}");
  });

  test("skips a matching stage without network access and restages when forced", async () => {
    await stageArchive(posixArchive());
    expect((await stage()).skipped).toBe(true);

    const fetchFn = releaseServer(
      "dgpt-linux-x64.tar.gz",
      posixArchive({ dgpt: "rebuilt", ...PAYLOAD }),
    );
    const { stageDir, skipped } = await stage({ force: true, fetchFn });
    expect(skipped).toBe(false);
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("rebuilt");
    expect(fs.readdirSync(stageRoot)).toEqual(["linux-x64"]);
  });

  test("restages from the verified cache when a staged file is gone", async () => {
    const { stageDir } = await stageArchive(posixArchive());
    fs.rmSync(path.join(stageDir, "LICENSE"));
    expect((await stage()).skipped).toBe(false);
    expect(fs.existsSync(path.join(stageDir, "LICENSE"))).toBe(true);
  });

  test("does not reuse the stage or cache of another repo", async () => {
    await stageArchive(posixArchive());
    const fetchFn = releaseServer(
      "dgpt-linux-x64.tar.gz",
      posixArchive({ dgpt: "fork", ...PAYLOAD }),
    );
    const { stageDir } = await stage({ repo: "someone/fork", fetchFn });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("fork");
  });

  test("fails closed on a hash mismatch, drops the download and keeps the old stage", async () => {
    const { stageDir } = await stageArchive(posixArchive());
    const asset = "dgpt-linux-x64.tar.gz";
    const fetchFn = releaseServer(asset, posixArchive(), `${"0".repeat(64)}  ${asset}\n`);
    await expect(stage({ force: true, fetchFn })).rejects.toThrow(`SHA-256 mismatch for ${asset}`);
    expect(fs.readdirSync(path.join(cacheRoot, "v2.0.0"))).toEqual([]);
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("binary");
    expect(fs.readdirSync(stageRoot)).toEqual(["linux-x64"]);
  });

  test("rejects a release whose checksums do not list the asset", async () => {
    const sums = `${"0".repeat(64)}  other.zip\n`;
    const fetchFn = releaseServer("dgpt-linux-x64.tar.gz", posixArchive(), sums);
    await expect(stage({ fetchFn })).rejects.toThrow("no entry for dgpt-linux-x64.tar.gz");
  });

  test("leaves nothing behind when a download breaks off", async () => {
    const fetchFn = async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array([1, 2, 3]));
            controller.error(new Error("connection reset"));
          },
        }),
      );
    await expect(stage({ fetchFn })).rejects.toThrow("connection reset");
    expect(fs.readdirSync(path.join(cacheRoot, "v2.0.0"))).toEqual([]);
    expect(fs.readdirSync(stageRoot)).toEqual([]);
  });

  test("reports an HTTP error", async () => {
    const fetchFn = async () => new Response("missing", { status: 404 });
    await expect(stage({ fetchFn })).rejects.toThrow("HTTP 404");
  });

  test("rejects an archive without a required file", async () => {
    const { LICENSE: _license, ...files } = PAYLOAD;
    await expect(stageArchive(posixArchive({ dgpt: "binary", ...files }))).rejects.toThrow(
      "missing required files: LICENSE",
    );
    await expect(stageArchive(posixArchive(PAYLOAD))).rejects.toThrow();
    expect(fs.readdirSync(stageRoot)).toEqual([]);
  });

  test("rejects a payload of another version", async () => {
    const files = { dgpt: "binary", ...PAYLOAD, "package.json": '{"version":"1.9.0"}' };
    await expect(stageArchive(posixArchive(files))).rejects.toThrow("is version 1.9.0");
  });
});

describe("unsafe archives", () => {
  test.each(["../x", "a/../../x", "/etc/x", "C:/x", "a\\..\\x", ""])("refuses path %j", (name) => {
    expect(() => assertSafeEntryPath(name)).toThrow("Unsafe path in dgpt archive");
  });

  test.each(["dgpt/", "dgpt/native/..hidden/x.node"])("accepts path %j", (name) => {
    expect(() => assertSafeEntryPath(name)).not.toThrow();
  });

  test.each([
    ["a parent path", { name: "dgpt/../../../escaped", content: "x" }, "Unsafe path"],
    [
      "a symlink",
      { name: "dgpt/link", type: "2", linkname: "../../.." },
      "Unsupported SymbolicLink",
    ],
    ["a hard link", { name: "dgpt/link", type: "1", linkname: "/etc/passwd" }, "Unsupported Link"],
  ])("refuses a tarball with %s", async (_label, entry, message) => {
    await expect(stageArchive(posixArchive(undefined, [entry]))).rejects.toThrow(message);
    expect(fs.readdirSync(stageRoot)).toEqual([]);
    expect(fs.readdirSync(root).sort()).toEqual(["cache", "vendor"]);
  });

  test("refuses a zip with a parent path", async () => {
    const archive = await zipArchive({ "dgpt.exe": "x", ...PAYLOAD, "../../escaped": "x" });
    const fetchFn = releaseServer("dgpt-windows-x64.zip", archive);
    await expect(stage({ platform: "win32", fetchFn })).rejects.toThrow("Unsafe path");
  });

  test("refuses a zip with a symlink", async () => {
    const zip = new JSZip();
    zip.file("link", "../../..", { unixPermissions: 0o120777 });
    const archive = await zip.generateAsync({ type: "nodebuffer", platform: "UNIX" });
    const fetchFn = releaseServer("dgpt-windows-x64.zip", archive);
    await expect(stage({ platform: "win32", fetchFn })).rejects.toThrow("Unsupported link");
  });
});

describe("stageDgpt --from-dir", () => {
  test("verifies and unpacks a local release archive", async () => {
    const fromDir = path.join(root, "release");
    const archive = posixArchive();
    writeFiles(fromDir, {
      "dgpt-linux-x64.tar.gz": archive,
      SHA256SUMS: `${sha256(archive)}  dgpt-linux-x64.tar.gz\n`,
    });
    expect((await stage({ fromDir })).marker.sha256).toBe(sha256(archive));

    fs.writeFileSync(path.join(fromDir, "dgpt-linux-x64.tar.gz"), "tampered");
    await expect(stage({ fromDir })).rejects.toThrow("SHA-256 mismatch");
    // The files in fromDir belong to the user.
    expect(fs.readdirSync(fromDir).sort()).toEqual(["SHA256SUMS", "dgpt-linux-x64.tar.gz"]);
  });

  test("copies an unpacked build, wrapped or not, and picks up changes", async () => {
    const fromDir = path.join(root, "build");
    writeFiles(path.join(fromDir, "dgpt"), { dgpt: "first", ...PAYLOAD });
    const { stageDir, marker } = await stage({ fromDir });
    expect(marker.sha256).toBeNull();
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("first");

    writeFiles(path.join(fromDir, "dgpt"), { dgpt: "second" });
    await stage({ fromDir: path.join(fromDir, "dgpt") });
    expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("second");
  });

  test("rejects a directory without dgpt", async () => {
    await expect(stage({ fromDir: root })).rejects.toThrow("neither a dgpt release archive");
  });
});

test("readValidStage verifies integrity and rejects tampering, links, malformed markers, and unverified stages", async () => {
  const { stageDir } = await stageArchive(posixArchive());
  const request = { stageRoot, platform: "linux", arch: "x64", repo: "Leehyunbin0131/dgpt-cli" };
  expect(readValidStage({ ...request, version: "v2.0.0" })).not.toBeNull();
  expect(readValidStage({ ...request, version: "v2.0.1" })).toBeNull();

  // Modified executable must be rejected and restaged on next stageDgpt call.
  fs.writeFileSync(path.join(stageDir, "dgpt"), "tampered");
  expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
  expect((await stage()).skipped).toBe(false);
  expect(fs.readFileSync(path.join(stageDir, "dgpt"), "utf8")).toBe("binary");

  // Extra unexpected file (including __proto__) must be rejected.
  for (const extraName of ["extra.bin", "__proto__"]) {
    const extra = path.join(stageDir, extraName);
    fs.writeFileSync(extra, "surprise");
    expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
    fs.rmSync(extra);
    expect(readValidStage({ ...request, version: "v2.0.0" })).not.toBeNull();
  }

  // Unexpected symlink in payload or symlinked marker must be rejected.
  const markerPath = path.join(stageDir, ".dgpt-stage.json");
  const originalMarkerText = fs.readFileSync(markerPath, "utf8");
  const originalMarker = JSON.parse(originalMarkerText);
  if (process.platform !== "win32") {
    const link = path.join(stageDir, "link");
    fs.symlinkSync("/etc/passwd", link);
    expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
    fs.rmSync(link);

    const externalMarker = path.join(root, "external-marker.json");
    fs.writeFileSync(externalMarker, originalMarkerText);
    fs.rmSync(markerPath);
    fs.symlinkSync(externalMarker, markerPath);
    expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
    fs.rmSync(markerPath);
    fs.writeFileSync(markerPath, originalMarkerText);
    expect(readValidStage({ ...request, version: "v2.0.0" })).not.toBeNull();
  }

  // Malformed archive checksum or missing file manifest must be rejected.
  fs.writeFileSync(markerPath, JSON.stringify({ ...originalMarker, sha256: "not-a-sha256" }));
  expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();

  // Unverified local stage (`sha256: null`) is rejected unless allowUnverified is set.
  fs.writeFileSync(markerPath, JSON.stringify({ ...originalMarker, sha256: null }));
  expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
  expect(readValidStage({ ...request, version: "v2.0.0", allowUnverified: true })).not.toBeNull();

  // Corrupt JSON marker must be rejected.
  fs.writeFileSync(markerPath, "{");
  expect(readValidStage({ ...request, version: "v2.0.0" })).toBeNull();
});

test("can be imported by a process whose first argument is not a file", () => {
  const moduleUrl = new URL("./stage-dgpt.mjs", import.meta.url).href;
  const code = `import(${JSON.stringify(moduleUrl)}).then((m) => console.log(m.STAGE_MARKER))`;
  const result = spawnSync(process.execPath, ["-e", code, path.join(root, "missing")], {
    encoding: "utf8",
  });
  expect(result.stderr).toBe("");
  expect(result.stdout.trim()).toBe(".dgpt-stage.json");
});
