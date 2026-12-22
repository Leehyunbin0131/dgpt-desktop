import type pino from "pino";
import { PRIMARY_AGENT_PROVIDER_ID } from "@getpaseo/protocol/dgpt-product";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ProviderSnapshotManager } from "../../agent/provider-snapshot-manager.js";
import {
  clearDgptApiKey,
  DgptAuthError,
  readDgptAuthStatus,
  resolveDgptGatewayUrl,
  setDgptApiKey,
  type DgptAuthOptions,
  type DgptAuthStatus,
} from "../../agent/providers/dgpt/auth-store.js";

type DgptAuthRequest<Type extends SessionInboundMessage["type"]> = Extract<
  SessionInboundMessage,
  { type: Type }
>;

export interface DgptAuthSessionOptions {
  host: {
    emit(message: SessionOutboundMessage): void;
    invalidateProviderAvailability(provider: string): void;
  };
  providerSnapshotManager: Pick<
    ProviderSnapshotManager,
    "refreshSettingsSnapshot" | "resolveProviderEnv"
  >;
  logger: pino.Logger;
  homeDir?: string;
  fetchImpl?: typeof fetch;
}

const UNKNOWN_STATUS: DgptAuthStatus = { configured: false, source: "none", keyHint: null };

/**
 * The host's D:GPT API key, for clients. The key arrives here once and never goes back out. Only
 * `DgptAuthError` messages are sent or logged, because those are known not to contain it.
 */
export class DgptAuthSession {
  constructor(private readonly options: DgptAuthSessionOptions) {}

  async handleGetStatus(msg: DgptAuthRequest<"dgpt.auth.get_status.request">): Promise<void> {
    const { requestId } = msg;
    let status = UNKNOWN_STATUS;
    let gatewayUrl: string | undefined;
    let error: string | null = null;
    try {
      const auth = this.authOptions();
      status = await readDgptAuthStatus(auth);
      gatewayUrl = resolveDgptGatewayUrl(auth.env);
    } catch (cause) {
      error = this.describeFailure(cause, "Could not read the D:GPT API key status");
    }
    this.options.host.emit({
      type: "dgpt.auth.get_status.response",
      payload: { requestId, ...status, ...(gatewayUrl ? { gatewayUrl } : {}), error },
    });
  }

  async handleSetApiKey(msg: DgptAuthRequest<"dgpt.auth.set_api_key.request">): Promise<void> {
    const { requestId } = msg;
    try {
      const result = await setDgptApiKey(msg.apiKey, {
        ...this.authOptions(),
        fetchImpl: this.options.fetchImpl,
      });
      await this.refreshModels();
      this.options.host.emit({
        type: "dgpt.auth.set_api_key.response",
        payload: { requestId, success: true, ...result, error: null },
      });
    } catch (cause) {
      const error = this.describeFailure(cause, "Could not save the D:GPT API key");
      const status = await this.currentStatus();
      this.options.host.emit({
        type: "dgpt.auth.set_api_key.response",
        payload: { requestId, success: false, ...status, error },
      });
    }
  }

  async handleClearApiKey(msg: DgptAuthRequest<"dgpt.auth.clear_api_key.request">): Promise<void> {
    const { requestId } = msg;
    try {
      const status = await clearDgptApiKey(this.authOptions());
      await this.refreshModels();
      this.options.host.emit({
        type: "dgpt.auth.clear_api_key.response",
        payload: { requestId, success: true, ...status, error: null },
      });
    } catch (cause) {
      const error = this.describeFailure(cause, "Could not remove the D:GPT API key");
      const status = await this.currentStatus();
      this.options.host.emit({
        type: "dgpt.auth.clear_api_key.response",
        payload: { requestId, success: false, ...status, error },
      });
    }
  }

  /**
   * `config.json` can move the CLI's folder or gateway, so always use the provider's configured
   * environment and fail closed rather than falling back to the daemon's base `process.env`.
   */
  private authOptions(): DgptAuthOptions {
    let env: NodeJS.ProcessEnv | null;
    try {
      env = this.options.providerSnapshotManager.resolveProviderEnv(PRIMARY_AGENT_PROVIDER_ID);
    } catch {
      env = null;
    }
    if (!env) {
      throw new DgptAuthError("D:GPT provider configuration is not available on this host.");
    }
    return { env, homeDir: this.options.homeDir };
  }

  /** Models depend on the key. The key is already saved, so a failed refresh is not a failed save. */
  private async refreshModels(): Promise<void> {
    try {
      this.options.host.invalidateProviderAvailability(PRIMARY_AGENT_PROVIDER_ID);
      await this.options.providerSnapshotManager.refreshSettingsSnapshot({
        providers: [PRIMARY_AGENT_PROVIDER_ID],
      });
    } catch (error) {
      const errorCode =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        typeof (error as { code?: unknown }).code === "string"
          ? (error as { code: string }).code
          : undefined;
      this.options.logger.warn(
        {
          errorName: error instanceof Error ? error.name : typeof error,
          ...(errorCode ? { errorCode } : {}),
        },
        "Failed to refresh D:GPT models",
      );
    }
  }

  private async currentStatus(): Promise<DgptAuthStatus> {
    try {
      return await readDgptAuthStatus(this.authOptions());
    } catch {
      return UNKNOWN_STATUS;
    }
  }

  private describeFailure(cause: unknown, summary: string): string {
    const reason = cause instanceof DgptAuthError ? cause.message : null;
    this.options.logger.warn(
      reason ? { reason } : { errorName: cause instanceof Error ? cause.name : typeof cause },
      summary,
    );
    return reason ?? `${summary}.`;
  }
}
