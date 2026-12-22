#!/usr/bin/env node
// Downloads a dgpt CLI release, verifies it and unpacks it to vendor/dgpt/<target>.
// bundle-dgpt.js copies that directory into the packaged app.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const DEFAULT_DGPT_REPO = "Leehyunbin0131/dgpt-cli";
export const DEFAULT_DGPT_VERSION = "v2.0.0";
export const STAGE_MARKER = ".dgpt-stage.json";

const CHECKSUMS_FILE = "SHA256SUMS";
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_STAGE_ROOT = path.join(desktopRoot, "vendor", "dgpt");
export const DEFAULT_CACHE_ROOT = path.join(desktopRoot, ".cache", "dgpt");

const TARGET_PLATFORMS = { darwin: "darwin", linux: "linux", win32: "windows", windows: "windows" };
const TARGET_ARCHES = new Set(["x64", "arm64"]);

export function resolveDgptTarget(platform, arch) {
  const targetPlatform = Object.hasOwn(TARGET_PLATFORMS, platform)
    ? TARGET_PLATFORMS[platform]
    : null;
  if (!targetPlatform || !TARGET_ARCHES.has(arch)) {
    throw new Error(
      `dgpt has no release for ${platform}-${arch}. Supported: darwin, linux and win32 on x64 or arm64.`,
    );
  }

  const target = `${targetPlatform}-${arch}`;
  const windows = targetPlatform === "windows";
  return {
    target,
    asset: `dgpt-${target}.${windows ? "zip" : "tar.gz"}`,
    executableName: windows ? "dgpt.exe" : "dgpt",
    archiveKind: windows ? "zip" : "tar.gz",
  };
}

// The version and repo become directory names and URL segments, so their shape is checked.
export function resolveDgptRelease({ version, repo, env = process.env } = {}) {
  const requested = version || env.DGPT_CLI_VERSION || DEFAULT_DGPT_VERSION;
  const normalized = requested.startsWith("v") ? requested : `v${requested}`;
  if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(normalized)) {
    throw new Error(`Invalid dgpt version "${requested}". Expected vX.Y.Z.`);
  }

  const resolvedRepo = repo || env.DGPT_CLI_REPO || DEFAULT_DGPT_REPO;
  if (!/^[A-Za-z0-9-]+\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/.test(resolvedRepo)) {
    throw new Error(`Invalid dgpt repository "${resolvedRepo}". Expected owner/name.`);
  }
  return { version: normalized, repo: resolvedRepo };
}

export function parseSha256Sums(text) {
  const sums = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (line === "") continue;
    const match = /^([0-9a-fA-F]{64}) {2}([^\s/\\]+)$/.exec(line);
    if (!match) {
      throw new Error(`Malformed ${CHECKSUMS_FILE} line: ${JSON.stringify(line)}`);
    }
    const sha256 = match[1].toLowerCase();
    const filename = match[2];
    if (sums.has(filename) && sums.get(filename) !== sha256) {
      throw new Error(`${CHECKSUMS_FILE} has conflicting entries for ${filename}`);
    }
    sums.set(filename, sha256);
  }
  return sums;
}

function readExpectedSha256(checksumsPath, asset) {
  const expected = parseSha256Sums(fs.readFileSync(checksumsPath, "utf8")).get(asset);
  if (!expected) {
    throw new Error(`${CHECKSUMS_FILE} has no entry for ${asset}`);
  }
  return expected;
}

async function sha256File(filePath) {
  const hash = createHash("sha256");
  await pipeline(fs.createReadStream(filePath), hash);
  return hash.digest("hex");
}

export async function verifyArchive({ archivePath, checksumsPath, asset }) {
  const expected = readExpectedSha256(checksumsPath, asset);
  const actual = await sha256File(archivePath);
  if (actual !== expected) {
    throw new Error(`SHA-256 mismatch for ${asset}: expected ${expected}, got ${actual}`);
  }
  return actual;
}

async function downloadFile(url, destination, fetchFn) {
  const partial = `${destination}.${randomUUID()}.partial`;
  try {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(partial));
    fs.renameSync(partial, destination);
  } catch (error) {
    throw new Error(`Could not download ${url}: ${error.message}`, { cause: error });
  } finally {
    fs.rmSync(partial, { force: true });
  }
}

async function fetchVerifiedArchive({ repo, version, asset, cacheRoot, fetchFn, force }) {
  // Releases of an override repo must not be mistaken for the default repo's.
  const cacheDir =
    repo === DEFAULT_DGPT_REPO
      ? path.join(cacheRoot, version)
      : path.join(cacheRoot, repo.replace("/", "__"), version);
  fs.mkdirSync(cacheDir, { recursive: true });

  const archivePath = path.join(cacheDir, asset);
  const checksumsPath = path.join(cacheDir, CHECKSUMS_FILE);
  const baseUrl = `https://github.com/${repo}/releases/download/${version}`;
  for (const [filePath, name] of [
    [checksumsPath, CHECKSUMS_FILE],
    [archivePath, asset],
  ]) {
    if (force || !fs.existsSync(filePath)) {
      console.log(`Downloading ${baseUrl}/${name}`);
      await downloadFile(`${baseUrl}/${name}`, filePath, fetchFn);
    }
  }

  try {
    return { archivePath, sha256: await verifyArchive({ archivePath, checksumsPath, asset }) };
  } catch (error) {
    // Either file can be the bad one. Without both, the next run downloads them again.
    fs.rmSync(archivePath, { force: true });
    fs.rmSync(checksumsPath, { force: true });
    throw error;
  }
}

export function assertSafeEntryPath(entryPath) {
  const unsafe =
    entryPath === "" ||
    entryPath.startsWith("/") ||
    // Backslashes and colons are separators, drives or streams on Windows.
    /[\\:]/.test(entryPath) ||
    entryPath.includes("\0") ||
    entryPath.split("/").includes("..");
  if (unsafe) {
    throw new Error(`Unsafe path in dgpt archive: ${JSON.stringify(entryPath)}`);
  }
}

// Both libraries come with packages this workspace already declares. mac-sign.js resolves
// @electron/osx-sign the same way.
function loadTar() {
  const builderPackage = createRequire(import.meta.url).resolve("electron-builder/package.json");
  const libPackage = createRequire(builderPackage).resolve("app-builder-lib/package.json");
  return createRequire(libPackage)("tar");
}

function loadJsZip() {
  const unzipCrx = createRequire(import.meta.url).resolve("unzip-crx-3");
  return createRequire(unzipCrx)("jszip");
}

const TAR_FILE_TYPES = new Set(["File", "OldFile", "ContiguousFile", "Directory"]);

async function extractTarGz(archivePath, destination) {
  const tar = loadTar();
  const entries = [];
  await tar.t({
    file: archivePath,
    strict: true,
    onReadEntry: (entry) => entries.push({ path: entry.path, type: entry.type }),
  });
  for (const entry of entries) {
    assertSafeEntryPath(entry.path);
    // dgpt releases have no links, so refusing them all avoids resolving link chains.
    if (!TAR_FILE_TYPES.has(entry.type)) {
      throw new Error(`Unsupported ${entry.type} in dgpt archive: ${JSON.stringify(entry.path)}`);
    }
  }
  await tar.x({ file: archivePath, cwd: destination, strict: true, preserveOwner: false });
}

const S_IFMT = 0o170000;
const S_IFREG = 0o100000;
const S_IFDIR = 0o040000;

async function extractZip(archivePath, destination) {
  const JSZip = loadJsZip();
  const zip = await JSZip.loadAsync(fs.readFileSync(archivePath), { checkCRC32: true });
  const entries = Object.values(zip.files);
  for (const entry of entries) {
    // JSZip rewrites "../" out of names and keeps the original here.
    const name = entry.unsafeOriginalName ?? entry.name;
    assertSafeEntryPath(name);
    const fileType = (entry.unixPermissions ?? 0) & S_IFMT;
    if (fileType !== 0 && fileType !== S_IFREG && fileType !== S_IFDIR) {
      throw new Error(`Unsupported link or device in dgpt archive: ${JSON.stringify(name)}`);
    }
  }
  for (const entry of entries) {
    const outputPath = path.join(destination, entry.name);
    if (entry.dir) {
      fs.mkdirSync(outputPath, { recursive: true });
      continue;
    }
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, await entry.async("nodebuffer"));
  }
}

export async function extractArchive({ archivePath, archiveKind, destination }) {
  if (archiveKind === "zip") {
    await extractZip(archivePath, destination);
  } else {
    await extractTarGz(archivePath, destination);
  }
}

function isFile(filePath) {
  return fs.lstatSync(filePath, { throwIfNoEntry: false })?.isFile() ?? false;
}

// macOS and Linux archives wrap everything in dgpt/. Windows archives do not.
function findPayloadRoot(directory, executableName) {
  for (const candidate of [directory, path.join(directory, "dgpt")]) {
    if (isFile(path.join(candidate, executableName))) return candidate;
  }
  return null;
}

function listMissingFiles(directory, executableName) {
  return [executableName, "package.json", "LICENSE", "LICENSE-MIT"].filter(
    (name) => !isFile(path.join(directory, name)),
  );
}

function assertPayload(directory, { executableName, version }) {
  const missing = listMissingFiles(directory, executableName);
  if (missing.length > 0) {
    throw new Error(`dgpt payload is missing required files: ${missing.join(", ")}`);
  }
  const packaged = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
  if (`v${packaged.version}` !== version) {
    throw new Error(`dgpt payload is version ${packaged.version}, but ${version} was requested`);
  }
}

function isSha256Hex(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

function sha256FileSync(filePath) {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

/**
 * Walks a staged payload directory and returns sorted POSIX-relative file hashes.
 * Returns null if any symlink, special file, or unreadable entry is encountered.
 */
export function computeStageFileManifest(directory) {
  const files = Object.create(null);
  const visit = (currentDir, prefix) => {
    const entries = fs.readdirSync(currentDir).sort();
    for (const name of entries) {
      if (prefix === "" && name === STAGE_MARKER) continue;
      const fullPath = path.join(currentDir, name);
      const stat = fs.lstatSync(fullPath, { throwIfNoEntry: false });
      if (!stat) return false;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (stat.isDirectory()) {
        if (!visit(fullPath, rel)) return false;
      } else if (stat.isFile()) {
        files[rel] = sha256FileSync(fullPath);
      } else {
        return false;
      }
    }
    return true;
  };
  try {
    if (!fs.lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return null;
    return visit(directory, "") ? files : null;
  } catch {
    return null;
  }
}

function matchesPayloadVersion(directory, version) {
  try {
    const packaged = JSON.parse(fs.readFileSync(path.join(directory, "package.json"), "utf8"));
    return `v${packaged.version}` === version;
  } catch {
    return false;
  }
}

function isValidStageMarker(marker, { version, target, repo, asset, allowUnverified }) {
  if (!marker || typeof marker !== "object" || Array.isArray(marker)) return false;
  if (
    marker.version !== version ||
    marker.target !== target ||
    marker.repo !== repo ||
    marker.asset !== asset
  ) {
    return false;
  }
  const hasVerifiedHash = isSha256Hex(marker.sha256);
  const isAllowedLocal = marker.sha256 === null && allowUnverified === true;
  if (!hasVerifiedHash && !isAllowedLocal) return false;
  if (!marker.files || typeof marker.files !== "object" || Array.isArray(marker.files)) {
    return false;
  }
  const entries = Object.entries(marker.files);
  return entries.length > 0 && entries.every(([, digest]) => isSha256Hex(digest));
}

function matchesStageManifest(stageDir, expectedFiles) {
  const actualFiles = computeStageFileManifest(stageDir);
  if (!actualFiles) return false;
  const expectedEntries = Object.entries(expectedFiles);
  if (Object.keys(actualFiles).length !== expectedEntries.length) return false;
  return expectedEntries.every(
    ([rel, expectedDigest]) =>
      Object.hasOwn(actualFiles, rel) && actualFiles[rel] === expectedDigest,
  );
}

/**
 * The marker of a complete, integrity-verified stage of this release, or null when it has to be
 * staged again. Unverified local stages (`sha256: null`) are accepted only with `allowUnverified`.
 */
export function readValidStage({
  stageRoot = DEFAULT_STAGE_ROOT,
  platform,
  arch,
  version,
  repo,
  allowUnverified = false,
}) {
  const { target, asset, executableName } = resolveDgptTarget(platform, arch);
  const stageDir = path.join(stageRoot, target);
  const markerPath = path.join(stageDir, STAGE_MARKER);
  if (!fs.lstatSync(markerPath, { throwIfNoEntry: false })?.isFile()) return null;
  let marker;
  try {
    marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
  } catch {
    return null;
  }
  if (!isValidStageMarker(marker, { version, target, repo, asset, allowUnverified })) return null;
  if (listMissingFiles(stageDir, executableName).length > 0) return null;
  if (!matchesPayloadVersion(stageDir, version)) return null;
  return matchesStageManifest(stageDir, marker.files) ? marker : null;
}

function copyLocalPayload(fromDir, destination, executableName) {
  const payloadRoot = findPayloadRoot(fromDir, executableName);
  if (!payloadRoot) {
    throw new Error(`${fromDir} has neither a dgpt release archive nor ${executableName}`);
  }
  for (const entry of fs.readdirSync(payloadRoot, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() && !entry.isDirectory()) {
      throw new Error(`Unsupported link or device in ${entry.parentPath}: ${entry.name}`);
    }
  }
  fs.cpSync(payloadRoot, destination, { recursive: true });
}

/** Fills destination and returns the verified archive hash, or null for an unpacked local build. */
async function unpackRelease({
  release,
  targetInfo,
  fromDir,
  destination,
  cacheRoot,
  fetchFn,
  force,
}) {
  const { asset, archiveKind, executableName } = targetInfo;
  if (!fromDir) {
    const { archivePath, sha256 } = await fetchVerifiedArchive({
      ...release,
      asset,
      cacheRoot,
      fetchFn,
      force,
    });
    await extractArchive({ archivePath, archiveKind, destination });
    return sha256;
  }

  const archivePath = path.join(fromDir, asset);
  if (isFile(archivePath)) {
    const checksumsPath = path.join(fromDir, CHECKSUMS_FILE);
    const sha256 = await verifyArchive({ archivePath, checksumsPath, asset });
    await extractArchive({ archivePath, archiveKind, destination });
    return sha256;
  }
  copyLocalPayload(fromDir, destination, executableName);
  return null;
}

function replaceDirectory(source, destination, backup) {
  const hadPrevious = fs.existsSync(destination);
  if (hadPrevious) fs.renameSync(destination, backup);
  try {
    fs.renameSync(source, destination);
  } catch (error) {
    if (hadPrevious) fs.renameSync(backup, destination);
    throw error;
  }
}

/**
 * fromDir takes a directory with a release archive and SHA256SUMS, or an unpacked dgpt build.
 * It always restages, because a local build can change without a new version.
 */
export async function stageDgpt({
  platform = process.platform,
  arch = process.arch,
  version,
  repo,
  fromDir,
  force = false,
  stageRoot = DEFAULT_STAGE_ROOT,
  cacheRoot = DEFAULT_CACHE_ROOT,
  env = process.env,
  fetchFn = fetch,
} = {}) {
  const targetInfo = resolveDgptTarget(platform, arch);
  const release = resolveDgptRelease({ version, repo, env });
  const { target, asset, executableName } = targetInfo;
  const stageDir = path.join(stageRoot, target);

  if (!force && !fromDir) {
    const marker = readValidStage({ stageRoot, platform, arch, ...release });
    if (marker) {
      return { stageDir, marker, skipped: true };
    }
  }

  fs.mkdirSync(stageRoot, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(stageRoot, `.staging-${target}-`));
  try {
    const unpackDir = path.join(tempDir, "unpacked");
    fs.mkdirSync(unpackDir);
    const sha256 = await unpackRelease({
      release,
      targetInfo,
      fromDir,
      destination: unpackDir,
      cacheRoot,
      fetchFn,
      force,
    });

    const payloadRoot = findPayloadRoot(unpackDir, executableName) ?? unpackDir;
    assertPayload(payloadRoot, { executableName, version: release.version });
    if (executableName === "dgpt") {
      fs.chmodSync(path.join(payloadRoot, executableName), 0o755);
    }

    const files = computeStageFileManifest(payloadRoot);
    if (!files) {
      throw new Error(`Staged dgpt payload in ${payloadRoot} contains unsupported entries`);
    }
    const marker = { version: release.version, target, asset, sha256, repo: release.repo, files };
    fs.writeFileSync(path.join(payloadRoot, STAGE_MARKER), `${JSON.stringify(marker, null, 2)}\n`);
    replaceDirectory(payloadRoot, stageDir, path.join(tempDir, "previous"));
    return { stageDir, marker, skipped: false };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      platform: { type: "string" },
      arch: { type: "string" },
      version: { type: "string" },
      "from-dir": { type: "string" },
      force: { type: "boolean", default: false },
    },
  });
  const fromDir = values["from-dir"];
  const { stageDir, marker, skipped } = await stageDgpt({
    platform: values.platform,
    arch: values.arch,
    version: values.version,
    // npm runs workspace scripts from the workspace. INIT_CWD is where the user typed the command.
    fromDir: fromDir && path.resolve(process.env.INIT_CWD ?? process.cwd(), fromDir),
    force: values.force,
  });
  const action = skipped ? "Already staged" : "Staged";
  console.log(`${action} dgpt ${marker.version} (${marker.target}) at ${stageDir}`);
}

// bundle-dgpt.js imports this file, and the host's argv[1] does not have to be a file.
const invokedPath = process.argv[1];
if (
  invokedPath &&
  fs.existsSync(invokedPath) &&
  import.meta.url === pathToFileURL(fs.realpathSync(invokedPath)).href
) {
  main().catch((error) => {
    console.error(`stage-dgpt: ${error.message}`);
    process.exitCode = 1;
  });
}
