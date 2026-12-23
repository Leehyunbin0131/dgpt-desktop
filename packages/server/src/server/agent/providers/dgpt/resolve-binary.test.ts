import { describe, expect, test } from "vitest";
import { resolveDgptBinary, type ResolveDgptBinaryOptions } from "./resolve-binary.js";

const SOURCE_MODULE = "file:///work/packages/server/src/resolve-binary.ts";

function resolve(existing: string[], options: ResolveDgptBinaryOptions = {}): string {
  return resolveDgptBinary({
    env: {},
    platform: "linux",
    moduleUrl: SOURCE_MODULE,
    resourcesPath: null,
    executableExists: (candidate) => (existing.includes(candidate) ? candidate : null),
    ...options,
  });
}

describe("resolveDgptBinary", () => {
  test("a command named in the environment wins over the shipped one", () => {
    const shipped = "/opt/app/resources/dgpt/dgpt";
    const resourcesPath = "/opt/app/resources";
    const both = { DGPT_COMMAND: " /custom/dgpt ", DGPT_BIN: "/other/dgpt" };

    expect(resolve([shipped], { resourcesPath, env: both })).toBe("/custom/dgpt");
    expect(resolve([shipped], { resourcesPath, env: { DGPT_BIN: "/other/dgpt" } })).toBe(
      "/other/dgpt",
    );
    expect(resolve([shipped], { resourcesPath, env: { DGPT_COMMAND: "  " } })).toBe(shipped);
  });

  test.each(["app.asar", "app.asar.unpacked"])("finds the shipped binary from %s", (archive) => {
    const moduleUrl = `file:///opt/D%20GPT/resources/${archive}/node_modules/server/dist/a.js`;
    expect(resolve(["/opt/D GPT/resources/dgpt/dgpt"], { moduleUrl })).toBe(
      "/opt/D GPT/resources/dgpt/dgpt",
    );
  });

  test("finds the shipped binary from Electron's resources path", () => {
    expect(resolve(["/opt/app/resources/dgpt/dgpt"], { resourcesPath: "/opt/app/resources" })).toBe(
      "/opt/app/resources/dgpt/dgpt",
    );
  });

  test("finds the binary from PASEO_CLI, in the resources folder before its own folder", () => {
    const env = { PASEO_CLI: "/opt/app/resources/bin/dgpt-desktop" };
    const inResources = "/opt/app/resources/dgpt/dgpt";
    const sibling = "/opt/app/resources/bin/dgpt";

    expect(resolve([inResources, sibling], { env })).toBe(inResources);
    expect(resolve([sibling], { env })).toBe(sibling);
  });

  test("falls back to PATH when nothing is shipped", () => {
    expect(resolve([])).toBe("dgpt");
    expect(resolve([], { resourcesPath: "/opt/app/resources" })).toBe("dgpt");
  });

  test("ignores a relative PASEO_CLI, which would depend on the working directory", () => {
    expect(resolve(["dgpt/dgpt", "dgpt"], { env: { PASEO_CLI: "dgpt-desktop" } })).toBe("dgpt");
  });

  test("looks for dgpt.exe on Windows", () => {
    const shipped = "C:\\D GPT\\resources\\dgpt\\dgpt.exe";
    const windows = { platform: "win32" as const };

    expect(resolve([shipped], { ...windows, resourcesPath: "C:\\D GPT\\resources" })).toBe(shipped);
    expect(
      resolve([shipped], {
        ...windows,
        moduleUrl: "file:///C:/D%20GPT/resources/app.asar/node_modules/server/a.js",
      }),
    ).toBe(shipped);
    expect(
      resolve([shipped], {
        ...windows,
        env: { PASEO_CLI: "C:\\D GPT\\resources\\bin\\dgpt-desktop.cmd" },
      }),
    ).toBe(shipped);
    expect(resolve([], windows)).toBe("dgpt");
  });
});
