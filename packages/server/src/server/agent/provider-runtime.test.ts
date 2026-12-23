import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

import { createTestLogger } from "../../test-utils/test-logger.js";
import { createAgentProviderRuntime } from "./provider-runtime.js";
import { OpenCodeBridge } from "./providers/opencode/bridge.js";
import type { PaseoToolCatalog } from "./tools/types.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("agent provider runtime", () => {
  test("owns bridge injection, catalog forwarding, and idempotent shutdown", async () => {
    vi.spyOn(OpenCodeBridge.prototype, "start").mockResolvedValue();
    const setManifestCatalogFactory = vi
      .spyOn(OpenCodeBridge.prototype, "setManifestCatalogFactory")
      .mockImplementation(() => undefined);
    const close = vi.spyOn(OpenCodeBridge.prototype, "close").mockResolvedValue();
    const runtime = await createAgentProviderRuntime({
      paseoHome: "/tmp/paseo-provider-runtime-test",
      logger: createTestLogger(),
      snapshotManager: { providerOverrides: { opencode: { enabled: true } } },
    });
    const factory = () => emptyCatalog();

    expect(
      runtime.snapshotManager.getAgentManagerProviderState().clients.opencode?.capabilities
        .supportsNativePaseoTools,
    ).toBe(true);
    runtime.setPaseoToolCatalogFactory(factory);
    await Promise.all([runtime.shutdown(), runtime.shutdown()]);

    expect(setManifestCatalogFactory).toHaveBeenCalledOnce();
    expect(setManifestCatalogFactory).toHaveBeenCalledWith(factory);
    expect(close).toHaveBeenCalledOnce();
  });

  test("closes the bridge when startup fails", async () => {
    vi.spyOn(OpenCodeBridge.prototype, "start").mockRejectedValue(new Error("startup failed"));
    const close = vi.spyOn(OpenCodeBridge.prototype, "close").mockResolvedValue();

    await expect(
      createAgentProviderRuntime({
        paseoHome: "/tmp/paseo-provider-runtime-test",
        logger: createTestLogger(),
        snapshotManager: { providerOverrides: { opencode: { enabled: true } } },
      }),
    ).rejects.toThrow("startup failed");
    expect(close).toHaveBeenCalledOnce();
  });

  test("leaves OpenCode's config and runtime folders alone while OpenCode is off", async () => {
    const home = await createTempDir("dgpt-provider-runtime-", { cleanup: "manual" });
    vi.stubEnv("HOME", home);
    vi.stubEnv("USERPROFILE", home);
    vi.stubEnv("XDG_CONFIG_HOME", join(home, ".config"));
    vi.stubEnv("OPENCODE_CONFIG_DIR", undefined);
    const start = vi.spyOn(OpenCodeBridge.prototype, "start");
    try {
      const runtime = await createAgentProviderRuntime({
        paseoHome: join(home, ".dgpt-desktop"),
        logger: createTestLogger(),
        snapshotManager: {},
      });
      runtime.setPaseoToolCatalogFactory(() => emptyCatalog());
      await runtime.shutdown();

      expect(start).not.toHaveBeenCalled();
      expect(await readdir(home)).toEqual([]);
    } finally {
      await removeTempDir(home);
    }
  });

  test.each([
    ["OpenCode is enabled", { opencode: { enabled: true } }, true],
    ["a custom provider extends it", { mine: { extends: "opencode", label: "Mine" } }, true],
    [
      "that custom provider is off",
      { mine: { extends: "opencode", label: "Mine", enabled: false } },
      false,
    ],
    ["OpenCode is configured but not enabled", { opencode: { env: { A: "1" } } }, false],
  ])("decides whether to start the bridge when %s", async (_name, providerOverrides, started) => {
    const start = vi.spyOn(OpenCodeBridge.prototype, "start").mockResolvedValue();
    vi.spyOn(OpenCodeBridge.prototype, "close").mockResolvedValue();
    const runtime = await createAgentProviderRuntime({
      paseoHome: "/tmp/paseo-provider-runtime-test",
      logger: createTestLogger(),
      snapshotManager: { providerOverrides },
    });
    await runtime.shutdown();
    expect(start).toHaveBeenCalledTimes(started ? 1 : 0);
  });
});

function emptyCatalog(): PaseoToolCatalog {
  return {
    tools: new Map(),
    getTool: () => undefined,
    executeTool: async () => {
      throw new Error("Unknown tool");
    },
  };
}
