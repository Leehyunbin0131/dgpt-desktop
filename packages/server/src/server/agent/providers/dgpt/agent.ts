import type { Logger } from "pino";
import { PRIMARY_AGENT_PROVIDER_ID } from "@getpaseo/protocol/dgpt-product";
import type { AgentClientInstallation } from "../../agent-sdk-types.js";
import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";
import { createCliInstallation } from "../cli-installation.js";
import { PiRpcAgentClient } from "../pi/agent.js";
import type { PiRuntime } from "../pi/runtime.js";
import { resolveDgptBinary } from "./resolve-binary.js";

const DGPT_LABEL = "D:GPT";
const DGPT_INSTALL_URL = "https://github.com/Leehyunbin0131/dgpt-cli";

export interface DgptAgentClientOptions {
  logger: Logger;
  runtimeSettings?: ProviderRuntimeSettings;
  runtime?: PiRuntime;
  resolveBinary?: () => string;
}

/** The `dgpt` CLI is built on Pi and speaks its RPC protocol, with state folders of its own. */
export class DgptAgentClient extends PiRpcAgentClient {
  constructor(options: DgptAgentClientOptions) {
    const resolveBinary = options.resolveBinary ?? resolveDgptBinary;
    super({
      logger: options.logger,
      runtimeSettings: options.runtimeSettings,
      runtime: options.runtime,
      provider: PRIMARY_AGENT_PROVIDER_ID,
      label: DGPT_LABEL,
      defaultCommand: () => [resolveBinary()],
      agentDirEnv: "DGPT_CODING_AGENT_DIR",
      sessionDirEnv: "DGPT_CODING_AGENT_SESSION_DIR",
      configDirName: ".dgpt",
      installation: createDgptInstallation(options.runtimeSettings, resolveBinary),
    });
  }
}

/** Reports the version only. The desktop app ships the CLI, so it is not updated from here. */
function createDgptInstallation(
  runtimeSettings: ProviderRuntimeSettings | undefined,
  resolveBinary: () => string,
): AgentClientInstallation {
  return {
    installUrl: DGPT_INSTALL_URL,
    inspect: async (context) =>
      createCliInstallation({
        name: DGPT_LABEL,
        defaultBinary: resolveBinary(),
        runtimeSettings,
        installUrl: DGPT_INSTALL_URL,
      }).inspect!(context),
  };
}
