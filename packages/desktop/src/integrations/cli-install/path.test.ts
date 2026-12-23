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
        executablePath: "/Applications/DGPT for Desktop.app/Contents/MacOS/DGPT for Desktop",
        shimPath: "/Applications/DGPT for Desktop.app/Contents/Resources/bin/dgpt-desktop",
      }),
    ).toBe("/Applications/DGPT for Desktop.app/Contents/Resources/bin/dgpt-desktop");
  });

  it("prefers the original AppImage path on linux", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/tmp/.mount_paseo123/paseo",
        shimPath: "/tmp/.mount_paseo123/resources/bin/dgpt-desktop",
        appImagePath: "/home/user/Applications/DGPT-for-Desktop.AppImage",
      }),
    ).toBe("/home/user/Applications/DGPT-for-Desktop.AppImage");
  });

  it("uses the bundled shim for packaged linux installs outside an AppImage", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/DGPT for Desktop/dgpt-desktop",
        shimPath: "/opt/DGPT for Desktop/resources/bin/dgpt-desktop",
      }),
    ).toBe("/opt/DGPT for Desktop/resources/bin/dgpt-desktop");
  });

  it("falls back to the shim on windows and in development", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "win32",
        isPackaged: true,
        executablePath:
          "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT for Desktop\\DGPT for Desktop.exe",
        shimPath:
          "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT for Desktop\\resources\\bin\\dgpt-desktop.cmd",
      }),
    ).toBe(
      "C:\\Users\\user\\AppData\\Local\\Programs\\DGPT for Desktop\\resources\\bin\\dgpt-desktop.cmd",
    );

    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/opt/DGPT for Desktop/dgpt-desktop",
        shimPath: "/opt/DGPT for Desktop/resources/bin/dgpt-desktop",
      }),
    ).toBe("/opt/DGPT for Desktop/resources/bin/dgpt-desktop");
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
        executablePath: "/opt/DGPT for Desktop/dgpt-desktop",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/opt/DGPT for Desktop", "resources", "bin", "dgpt-desktop"));
    expect(
      resolveCliShimPath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/DGPT for Desktop.app/Contents/MacOS/DGPT for Desktop",
        resolveWorkspaceCli,
      }),
    ).toBe(
      path.join(
        "/Applications/DGPT for Desktop.app",
        "Contents",
        "Resources",
        "bin",
        "dgpt-desktop",
      ),
    );
  });
});
