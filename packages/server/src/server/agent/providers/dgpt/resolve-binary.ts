import path from "node:path";
import { fileURLToPath } from "node:url";
import { executableExists as defaultExecutableExists } from "../../../../executable-resolution/executable-resolution.js";

const DGPT_COMMAND = "dgpt";

export interface ResolveDgptBinaryOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  moduleUrl?: string | URL;
  /** Electron's `process.resourcesPath`. Pass null when there is none. */
  resourcesPath?: string | null;
  executableExists?: (executablePath: string) => string | null;
}

/**
 * The `dgpt` to start: one named in the environment, then the one shipped with the desktop app,
 * then whatever PATH has. A shipped binary is returned as an absolute path because an AppImage's
 * own folders are removed from the PATH that child processes get.
 */
export function resolveDgptBinary(options: ResolveDgptBinaryOptions = {}): string {
  const env = options.env ?? process.env;
  const configured = env.DGPT_COMMAND?.trim() || env.DGPT_BIN?.trim();
  if (configured) return configured;

  const platform = options.platform ?? process.platform;
  const executableExists = options.executableExists ?? defaultExecutableExists;
  for (const candidate of bundledCandidates(options, env, platform)) {
    const found = executableExists(candidate);
    if (found) return found;
  }
  return DGPT_COMMAND;
}

function bundledCandidates(
  options: ResolveDgptBinaryOptions,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): string[] {
  const paths = platform === "win32" ? path.win32 : path.posix;
  const executable = platform === "win32" ? `${DGPT_COMMAND}.exe` : DGPT_COMMAND;
  const bundledIn = (resourcesDir: string) => paths.join(resourcesDir, DGPT_COMMAND, executable);
  const candidates: string[] = [];

  const archiveResources = resourcesDirFromModule(
    options.moduleUrl ?? import.meta.url,
    platform,
    paths,
  );
  if (archiveResources) candidates.push(bundledIn(archiveResources));

  const resourcesPath =
    options.resourcesPath === undefined ? electronResourcesPath() : options.resourcesPath;
  if (resourcesPath?.trim()) candidates.push(bundledIn(resourcesPath.trim()));

  // The desktop app's command is `<resources>/bin/dgpt-desktop`.
  const cli = env.PASEO_CLI?.trim();
  if (cli) {
    const binDir = paths.dirname(cli);
    candidates.push(bundledIn(paths.dirname(binDir)), paths.join(binDir, executable));
  }
  return candidates.filter((candidate) => paths.isAbsolute(candidate));
}

/** The folder holding `app.asar` when this module runs from inside it. */
function resourcesDirFromModule(
  moduleUrl: string | URL,
  platform: NodeJS.Platform,
  paths: path.PlatformPath,
): string | null {
  let modulePath: string;
  try {
    modulePath = fileURLToPath(moduleUrl, { windows: platform === "win32" });
  } catch {
    return null;
  }
  const archive = /[\\/]app\.asar(?:\.unpacked)?[\\/]/.exec(modulePath);
  return archive ? paths.normalize(modulePath.slice(0, archive.index)) : null;
}

function electronResourcesPath(): string | undefined {
  return (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
}
