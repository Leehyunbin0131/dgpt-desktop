import path from "node:path";
import { expect, test } from "vitest";
import macSign from "./mac-sign.js";

const { createMacSigner, needsPluginEntitlements, PLUGIN_HELPER_ENTITLEMENTS_PATH } = macSign;

const APP = path.resolve("/tmp/release/mac-arm64/DGPT for Desktop.app");
const NEEDS_PLUGIN_ENTITLEMENTS = [
  "Contents/Frameworks/DGPT for Desktop Helper (Plugin).app",
  "Contents/Frameworks/DGPT for Desktop Helper (Plugin).app/Contents/MacOS/DGPT for Desktop Helper (Plugin)",
  "Contents/Resources/dgpt/dgpt",
  "Contents/Resources/dgpt/native/darwin/prebuilds/darwin-arm64/darwin-platform.node",
  "Contents/Resources/dgpt/native/lib.dylib",
];
const KEEPS_DEFAULTS = [
  "",
  "Contents/MacOS/DGPT for Desktop",
  "Contents/Frameworks/DGPT for Desktop Helper.app",
  "Contents/Resources/bin/dgpt",
  "Contents/Resources/dgpt/photon_rs_bg.wasm",
  "Contents/Resources/dgpt-other/dgpt",
  "Contents/Resources/app.asar.unpacked/node_modules/node-pty/pty.node",
];

async function signedOptions(platform) {
  let received;
  const sign = createMacSigner({
    signAsync: async (options) => {
      received = options;
    },
  });
  await sign({
    app: APP,
    platform,
    optionsForFile: () => ({ entitlements: "default.plist", hardenedRuntime: true }),
  });
  return received;
}

test("signs the Plugin Helper and bundled dgpt code with the plugin entitlements", async () => {
  const { optionsForFile } = await signedOptions("darwin");
  for (const file of NEEDS_PLUGIN_ENTITLEMENTS) {
    expect(needsPluginEntitlements(path.join(APP, file), APP), file).toBe(true);
    expect(optionsForFile(path.join(APP, file)), file).toEqual({
      entitlements: PLUGIN_HELPER_ENTITLEMENTS_PATH,
      hardenedRuntime: true,
    });
  }
});

test("leaves every other file on the default entitlements", async () => {
  const { optionsForFile } = await signedOptions("darwin");
  for (const file of KEEPS_DEFAULTS) {
    expect(needsPluginEntitlements(path.join(APP, file), APP), file).toBe(false);
    expect(optionsForFile(path.join(APP, file)).entitlements, file).toBe("default.plist");
  }
});

test("leaves Mac App Store signing alone", async () => {
  const { optionsForFile } = await signedOptions("mas");
  expect(optionsForFile(path.join(APP, "Contents/Resources/dgpt/dgpt")).entitlements).toBe(
    "default.plist",
  );
});
