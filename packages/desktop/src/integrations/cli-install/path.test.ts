import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";
import { resolveCliInstallSourcePath, resolveCliShimPath } from "./path";

describe("cli-install-path", () => {
  it("uses the bundled shim for packaged macOS installs", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/DGPT Studio.app/Contents/MacOS/DGPT Studio",
        shimPath: "/Applications/DGPT Studio.app/Contents/Resources/bin/dgpt-studio",
      }),
    ).toBe("/Applications/DGPT Studio.app/Contents/Resources/bin/dgpt-studio");
  });

  it("prefers the original AppImage path on linux", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/tmp/.mount_paseo123/paseo",
        shimPath: "/tmp/.mount_paseo123/resources/bin/dgpt-studio",
        appImagePath: "/home/user/Applications/DGPT-Studio.AppImage",
      }),
    ).toBe("/home/user/Applications/DGPT-Studio.AppImage");
  });

  it("uses the bundled shim for packaged linux installs outside an AppImage", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/DGPT Studio/dgpt-studio",
        shimPath: "/opt/DGPT Studio/resources/bin/dgpt-studio",
      }),
    ).toBe("/opt/DGPT Studio/resources/bin/dgpt-studio");
  });

  it("falls back to the shim on windows and in development", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "win32",
        isPackaged: true,
        executablePath: "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT Studio\\DGPT Studio.exe",
        shimPath:
          "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT Studio\\resources\\bin\\dgpt-studio.cmd",
      }),
    ).toBe(
      "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT Studio\\resources\\bin\\dgpt-studio.cmd",
    );

    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/opt/DGPT Studio/dgpt-studio",
        shimPath: "/opt/DGPT Studio/resources/bin/dgpt-studio",
      }),
    ).toBe("/opt/DGPT Studio/resources/bin/dgpt-studio");
  });
});

describe("CLI executable selection", () => {
  const resolveWorkspaceCli = () =>
    createRequire(import.meta.url).resolve("@getpaseo/cli/bin/paseo");

  it("uses the workspace CLI for an unpackaged Electron launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/nix/store/electron/bin/electron",
        resolveWorkspaceCli,
      }),
    ).toBe(resolveWorkspaceCli());
  });

  it("uses the application shim for a packaged launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/DGPT Studio/dgpt-studio",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/opt/DGPT Studio", "resources", "bin", "dgpt-studio"));
    expect(
      resolveCliShimPath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/DGPT Studio.app/Contents/MacOS/DGPT Studio",
        resolveWorkspaceCli,
      }),
    ).toBe(
      path.join("/Applications/DGPT Studio.app", "Contents", "Resources", "bin", "dgpt-studio"),
    );
  });
});
