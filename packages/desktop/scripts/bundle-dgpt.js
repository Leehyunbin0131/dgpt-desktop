const fs = require("node:fs");
const path = require("node:path");

const { executableName } = require("./package-names.js");

const STAGE_COMMAND = "npm run stage:dgpt --workspace=@getpaseo/desktop";

// dgpt reads its sidecar files next to the real executable, so the shim runs it in place.
const POSIX_SHIM = `#!/bin/sh
set -eu

SCRIPT_PATH="$0"
while [ -L "$SCRIPT_PATH" ]; do
  DIR=$(CDPATH= cd -- "$(dirname -- "$SCRIPT_PATH")" && pwd)
  LINK_TARGET=$(readlink "$SCRIPT_PATH")
  case "$LINK_TARGET" in
    /*) SCRIPT_PATH="$LINK_TARGET" ;;
    *) SCRIPT_PATH="$DIR/$LINK_TARGET" ;;
  esac
done

DIR=$(CDPATH= cd -- "$(dirname -- "$SCRIPT_PATH")" && pwd)
exec "$DIR/../dgpt/dgpt" "$@"
`;

const WINDOWS_SHIM = '@echo off\r\n"%~dp0..\\dgpt\\dgpt.exe" %*\r\nexit /b %errorlevel%\r\n';

function resolveResourcesDir(appOutDir, platform) {
  return platform === "darwin"
    ? path.join(appOutDir, `${executableName(platform)}.app`, "Contents", "Resources")
    : path.join(appOutDir, "resources");
}

function writeShim(resourcesDir, platform) {
  const binDir = path.join(resourcesDir, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  if (platform === "win32") {
    fs.writeFileSync(path.join(binDir, "dgpt.cmd"), WINDOWS_SHIM);
    return;
  }
  const shimPath = path.join(binDir, "dgpt");
  fs.writeFileSync(shimPath, POSIX_SHIM);
  fs.chmodSync(shimPath, 0o755);
}

async function ensureStage({ platform, arch, stageRoot, env, stageFn }) {
  const staging = await import("./stage-dgpt.mjs");
  const release = staging.resolveDgptRelease({ env });
  const { target, executableName: dgptExecutable } = staging.resolveDgptTarget(platform, arch);
  const root = stageRoot ?? staging.DEFAULT_STAGE_ROOT;
  const allowUnverified = env.DGPT_ALLOW_UNVERIFIED_STAGE === "1";
  const request = { platform, arch, stageRoot: root, ...release };

  let marker = staging.readValidStage({ ...request, allowUnverified });
  if (!marker) {
    if (env.DGPT_AUTO_STAGE === "0") {
      const unverifiedMarker =
        !allowUnverified && staging.readValidStage({ ...request, allowUnverified: true });
      if (unverifiedMarker) {
        throw new Error(
          `dgpt ${release.version} for ${target} is an unverified local stage. Restage a verified release (${STAGE_COMMAND} -- --platform ${platform} --arch ${arch} --version ${release.version} --force) or set DGPT_ALLOW_UNVERIFIED_STAGE=1 to bundle it explicitly.`,
        );
      }
      throw new Error(
        `dgpt ${release.version} is not staged or failed integrity verification for ${target}. Run: ${STAGE_COMMAND} -- --platform ${platform} --arch ${arch} --version ${release.version}`,
      );
    }
    await (stageFn ?? staging.stageDgpt)({ ...request, env });
    marker = staging.readValidStage({ ...request, allowUnverified });
    if (!marker) {
      throw new Error(`Staging dgpt ${release.version} for ${target} left no usable files`);
    }
  }
  if (!marker.sha256) {
    console.warn(`WARNING: bundling an unverified local dgpt build for ${target}.`);
  }
  return {
    stageDir: path.join(root, target),
    stageMarker: staging.STAGE_MARKER,
    dgptExecutable,
    marker,
  };
}

async function bundleDgptIntoResources({
  appOutDir,
  platform,
  arch,
  stageRoot,
  env = process.env,
  stageFn,
}) {
  if (env.DGPT_SKIP_BUNDLE === "1") {
    console.warn("WARNING: DGPT_SKIP_BUNDLE=1, so this app is packaged without the dgpt CLI.");
    return { skipped: true };
  }

  const { stageDir, stageMarker, dgptExecutable, marker } = await ensureStage({
    platform,
    arch,
    stageRoot,
    env,
    stageFn,
  });

  const resourcesDir = resolveResourcesDir(appOutDir, platform);
  const dgptDir = path.join(resourcesDir, "dgpt");
  const markerPath = path.join(stageDir, stageMarker);
  fs.rmSync(dgptDir, { recursive: true, force: true });
  fs.cpSync(stageDir, dgptDir, { recursive: true, filter: (source) => source !== markerPath });
  if (platform !== "win32") {
    fs.chmodSync(path.join(dgptDir, dgptExecutable), 0o755);
  }

  fs.copyFileSync(path.join(stageDir, "LICENSE"), path.join(resourcesDir, "LICENSE-dgpt"));
  fs.copyFileSync(
    path.join(stageDir, "LICENSE-MIT"),
    path.join(resourcesDir, "LICENSE-dgpt-pi-MIT"),
  );
  writeShim(resourcesDir, platform);

  console.log(`Bundled dgpt ${marker.version} (${marker.target})`);
  return { skipped: false, dgptDir };
}

module.exports = { bundleDgptIntoResources, resolveResourcesDir };
