import { join } from "node:path";
import type { Logger } from "pino";
import { BUILTIN_PROVIDER_IDS } from "@getpaseo/protocol/provider-manifest";

import {
  ProviderSnapshotManager,
  type ProviderSnapshotManagerOptions,
} from "./provider-snapshot-manager.js";
import { OpenCodeBridge } from "./providers/opencode/bridge.js";
import type { PaseoToolCatalog } from "./tools/types.js";

export interface AgentProviderRuntime {
  snapshotManager: ProviderSnapshotManager;
  setPaseoToolCatalogFactory(factory: (() => Pick<PaseoToolCatalog, "tools">) | null): void;
  shutdown(): Promise<void>;
}

interface CreateAgentProviderRuntimeOptions {
  paseoHome: string;
  logger: Logger;
  snapshotManager: Omit<ProviderSnapshotManagerOptions, "logger" | "openCodeBridge">;
}

/**
 * Starting the bridge installs a plugin into the user's own OpenCode config folder, so it only
 * starts when `config.json` turns on OpenCode or a provider that extends it.
 */
function usesOpenCode(overrides: ProviderSnapshotManagerOptions["providerOverrides"]): boolean {
  return Object.entries(overrides ?? {}).some(([id, override]) =>
    id === "opencode"
      ? override.enabled === true
      : override.extends === "opencode" &&
        !BUILTIN_PROVIDER_IDS.includes(id) &&
        override.enabled !== false,
  );
}

export async function createAgentProviderRuntime(
  options: CreateAgentProviderRuntimeOptions,
): Promise<AgentProviderRuntime> {
  if (!usesOpenCode(options.snapshotManager.providerOverrides)) {
    const snapshotManager = createSnapshotManager(options);
    return {
      snapshotManager,
      setPaseoToolCatalogFactory: () => undefined,
      shutdown: () => snapshotManager.shutdown(),
    };
  }
  const configuredPort =
    options.snapshotManager.runtimeSettings?.opencode?.env?.PASEO_OPENCODE_BRIDGE_PORT;
  const port = configuredPort === undefined ? undefined : Number(configuredPort);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535))
    throw new Error("PASEO_OPENCODE_BRIDGE_PORT must be an integer between 1 and 65535");
  const bridge = new OpenCodeBridge({ paseoHome: options.paseoHome, logger: options.logger, port });
  try {
    await bridge.start();
    const snapshotManager = createSnapshotManager(options, bridge);
    let shutdownPromise: Promise<void> | null = null;
    return {
      snapshotManager,
      setPaseoToolCatalogFactory: (factory) => bridge.setManifestCatalogFactory(factory),
      shutdown: () => {
        shutdownPromise ??= shutdownProviderRuntime(snapshotManager, bridge);
        return shutdownPromise;
      },
    };
  } catch (error) {
    await bridge.close().catch(() => undefined);
    throw error;
  }
}

function createSnapshotManager(
  options: CreateAgentProviderRuntimeOptions,
  openCodeBridge?: OpenCodeBridge,
): ProviderSnapshotManager {
  return new ProviderSnapshotManager({
    catalogCachePath: join(options.paseoHome, "cache", "provider-catalogs.json"),
    ...options.snapshotManager,
    logger: options.logger.child({ module: "provider-snapshot-manager" }),
    openCodeBridge,
  });
}

async function shutdownProviderRuntime(
  snapshotManager: ProviderSnapshotManager,
  bridge: OpenCodeBridge,
): Promise<void> {
  try {
    await snapshotManager.shutdown();
  } finally {
    await bridge.close();
  }
}
