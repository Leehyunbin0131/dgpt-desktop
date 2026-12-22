import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

// The D:GPT API key form: the host's saved key and the one being typed.
// Plain TypeScript so the request ordering is testable without rendering (docs/forms.md).

export type DgptAuthClient = Pick<
  DaemonClient,
  "getDgptAuthStatus" | "setDgptApiKey" | "clearDgptApiKey"
>;

export type DgptAuthSource = "stored" | "env" | "none";

export interface DgptApiKeyHost {
  client: DgptAuthClient | null;
  connected: boolean;
  /** Null until the host has said which features it has. */
  supported: boolean | null;
}

export interface DgptApiKeyError {
  code: "empty" | "offline" | "saveFailed" | "clearFailed";
  /** The host's own words, when it gave any. */
  detail: string | null;
}

export interface DgptApiKeyFormSnapshot {
  loadState: "idle" | "loading" | "ready" | "error" | "unsupported";
  /** Why the status could not be read, when the host said. */
  loadError: string | null;
  configured: boolean;
  source: DgptAuthSource;
  /** A masked form of the key in use. */
  keyHint: string | null;
  gatewayUrl: string | null;
  draftKey: string;
  hasDraftKey: boolean;
  busy: null | "saving" | "clearing";
  inlineError: DgptApiKeyError | null;
  /** What just succeeded; the view words it. */
  feedbackMessage: null | "saved" | "cleared";
  /** Models the last saved key may use, as the host counted them while checking it. */
  lastSavedModelCount: number | null;
  /** Changes only when the input should empty itself, after a confirmed save. */
  resetKey: number;
}

export interface DgptApiKeyForm {
  getSnapshot: () => DgptApiKeyFormSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** The host's connection as it is now. Reads the key status whenever the host can answer. */
  setHost: (host: DgptApiKeyHost) => void;
  setDraftKey: (value: string) => void;
  load: () => Promise<void>;
  /** Checks and saves the typed key. True only once the host has saved it. */
  submit: () => Promise<boolean>;
  clear: () => Promise<boolean>;
}

const INITIAL: DgptApiKeyFormSnapshot = {
  loadState: "idle",
  loadError: null,
  configured: false,
  source: "none",
  keyHint: null,
  gatewayUrl: null,
  draftKey: "",
  hasDraftKey: false,
  busy: null,
  inlineError: null,
  feedbackMessage: null,
  lastSavedModelCount: null,
  resetKey: 0,
};

function readMessage(error: unknown): string | null {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.trim() || null;
}

export function createDgptApiKeyForm(): DgptApiKeyForm {
  const listeners = new Set<() => void>();
  let state = INITIAL;
  let host: DgptApiKeyHost = { client: null, connected: false, supported: null };
  // Every request takes the next number, and an answer counts only while its number is the latest.
  let generation = 0;

  function publish(change: Partial<DgptApiKeyFormSnapshot>): void {
    const next = { ...state, ...change };
    state = { ...next, hasDraftKey: next.draftKey.trim().length > 0 };
    for (const listener of listeners) listener();
  }

  function usableClient(): DgptAuthClient | null {
    return host.connected && host.supported === true ? host.client : null;
  }

  async function load(): Promise<void> {
    const client = usableClient();
    // A running save or removal answers with a newer status than this read would.
    if (!client || state.busy) return;
    const token = ++generation;
    // A status already on screen stays there while it is read again, and if that read fails.
    const hadStatus = state.loadState === "ready";
    if (!hadStatus) publish({ loadState: "loading", loadError: null });
    let failure: string | null;
    try {
      const status = await client.getDgptAuthStatus();
      if (token !== generation) return;
      if (status.error === null) {
        publish({
          loadState: "ready",
          loadError: null,
          configured: status.configured,
          source: status.source,
          keyHint: status.keyHint ?? null,
          gatewayUrl: status.gatewayUrl ?? null,
        });
        return;
      }
      failure = status.error.trim() || null;
    } catch (error) {
      if (token !== generation) return;
      failure = readMessage(error);
    }
    if (!hadStatus) publish({ loadState: "error", loadError: failure });
  }

  function failMutation(code: "saveFailed" | "clearFailed", detail: string | null): void {
    publish({ busy: null, inlineError: { code, detail } });
    // The request dropped any status read in flight, and one that timed out may still have worked.
    void load();
  }

  async function submit(): Promise<boolean> {
    if (state.busy) return false;
    const apiKey = state.draftKey.trim();
    if (!apiKey) {
      publish({ inlineError: { code: "empty", detail: null }, feedbackMessage: null });
      return false;
    }
    const client = usableClient();
    if (!client) {
      publish({ inlineError: { code: "offline", detail: null }, feedbackMessage: null });
      return false;
    }
    const token = ++generation;
    publish({ busy: "saving", inlineError: null, feedbackMessage: null });
    try {
      const result = await client.setDgptApiKey(apiKey);
      if (token !== generation) return false;
      if (!result.success) {
        failMutation("saveFailed", result.error?.trim() || null);
        return false;
      }
      publish({
        busy: null,
        loadState: "ready",
        loadError: null,
        configured: result.configured,
        source: result.source,
        keyHint: result.keyHint ?? null,
        draftKey: "",
        resetKey: state.resetKey + 1,
        feedbackMessage: "saved",
        lastSavedModelCount: result.modelCount ?? null,
      });
      return true;
    } catch (error) {
      if (token === generation) failMutation("saveFailed", readMessage(error));
      return false;
    }
  }

  async function clear(): Promise<boolean> {
    if (state.busy) return false;
    const client = usableClient();
    if (!client) {
      publish({ inlineError: { code: "offline", detail: null }, feedbackMessage: null });
      return false;
    }
    const token = ++generation;
    publish({ busy: "clearing", inlineError: null, feedbackMessage: null });
    try {
      const result = await client.clearDgptApiKey();
      if (token !== generation) return false;
      if (!result.success) {
        failMutation("clearFailed", result.error?.trim() || null);
        return false;
      }
      publish({
        busy: null,
        loadState: "ready",
        loadError: null,
        configured: result.configured,
        source: result.source,
        keyHint: result.keyHint ?? null,
        feedbackMessage: "cleared",
        lastSavedModelCount: null,
      });
      return true;
    } catch (error) {
      if (token === generation) failMutation("clearFailed", readMessage(error));
      return false;
    }
  }

  function setHost(next: DgptApiKeyHost): void {
    const previousClient = usableClient();
    host = next;
    const nextClient = usableClient();
    if (next.supported === false) {
      generation += 1;
      // Nothing here can be saved on this host, so a typed key must not hold up setup.
      publish({ ...INITIAL, loadState: "unsupported", resetKey: state.resetKey });
      return;
    }
    if (previousClient !== nextClient) {
      // Drop any in-flight read or mutation bound to the previous usable connection.
      generation += 1;
      if (state.busy) {
        publish({
          busy: null,
          inlineError: {
            code: state.busy === "saving" ? "saveFailed" : "clearFailed",
            detail: null,
          },
        });
      } else if (!nextClient && state.loadState === "loading") {
        publish({ loadState: "idle" });
      }
    }
    if (state.loadState === "unsupported") publish({ loadState: "idle" });
    void load();
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setHost,
    setDraftKey(draftKey) {
      if (state.busy || draftKey === state.draftKey) return;
      publish({ draftKey, inlineError: null, feedbackMessage: null });
    },
    load,
    submit,
    clear,
  };
}
