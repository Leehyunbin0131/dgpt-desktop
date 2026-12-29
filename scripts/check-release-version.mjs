import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseChangelogEntries } from "./changelog-utils.mjs";
import { isMainModule } from "./is-main-module.mjs";
import { getReleaseInfoFromSourceTag } from "./release-version-utils.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];
// Versioned on its own, and no other package depends on it.
const INDEPENDENT_PACKAGES = new Set(["@getpaseo/workflows"]);

/**
 * Lists everything in the checkout that does not carry the release version.
 *
 * The packaged app and its daemon read their versions from different package.json files,
 * and the app restarts a daemon whose version differs from its own. That ends running agents.
 */
export function findReleaseVersionProblems({ rootDir, version }) {
  const readJson = (file) => JSON.parse(readFileSync(path.join(rootDir, file), "utf8"));
  const problems = [];
  const expectVersion = (where, actual) => {
    if (actual !== version) problems.push(`${where} is ${actual ?? "missing"}`);
  };

  const rootManifest = readJson("package.json");
  const workspaceDirs = rootManifest.workspaces.flatMap((pattern) =>
    globSync(pattern, { cwd: rootDir }).map((dir) => dir.replaceAll("\\", "/")),
  );
  const manifests = ["", ...workspaceDirs].map((dir) => ({
    dir,
    manifest: dir ? readJson(`${dir}/package.json`) : rootManifest,
  }));
  const versioned = manifests.filter(({ manifest }) => !INDEPENDENT_PACKAGES.has(manifest.name));
  const versionedNames = new Set(versioned.map(({ manifest }) => manifest.name));
  const lock = readJson("package-lock.json");

  const expectPins = (where, manifest) => {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [name, range] of Object.entries(manifest?.[field] ?? {})) {
        // "*" always resolves to the workspace.
        if (versionedNames.has(name) && range !== "*") {
          expectVersion(`${where} ${field}.${name}`, range);
        }
      }
    }
  };

  expectVersion("package-lock.json version", lock.version);
  for (const { dir, manifest } of versioned) {
    expectVersion(path.posix.join(dir, "package.json"), manifest.version);
    expectVersion(`package-lock.json packages["${dir}"]`, lock.packages?.[dir]?.version);
  }
  for (const { dir, manifest } of manifests) {
    expectPins(path.posix.join(dir, "package.json"), manifest);
    expectPins(`package-lock.json packages["${dir}"]`, lock.packages?.[dir]);
  }

  const releases = parseChangelogEntries(
    readFileSync(path.join(rootDir, "docs/releases.md"), "utf8"),
  );
  if (!releases.some((entry) => entry.version === version)) {
    problems.push(`docs/releases.md has no entry for ${version}`);
  }
  return problems;
}

if (isMainModule(import.meta.url)) {
  const [flag, sourceTag] = process.argv.slice(2);
  if (flag !== "--source-tag" || !sourceTag) {
    process.stderr.write("Usage: node scripts/check-release-version.mjs --source-tag <tag>\n");
    process.exit(1);
  }
  const { version } = getReleaseInfoFromSourceTag(sourceTag);
  const problems = findReleaseVersionProblems({ rootDir: repoRoot, version });
  if (problems.length > 0) {
    process.stderr.write(`Tag ${sourceTag} needs version ${version} everywhere:\n`);
    for (const problem of problems) process.stderr.write(`- ${problem}\n`);
    process.exit(1);
  }
  process.stdout.write(`Every package is at ${version}.\n`);
}
