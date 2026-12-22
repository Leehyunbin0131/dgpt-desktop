import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import type { SessionOutboundMessage } from "../../messages.js";
import { DgptAuthSession } from "./dgpt-auth-session.js";

const KEY = "sk-dgpt-0123456789abcdef";
const HINT = "sk-dgpt-••••cdef";
const GATEWAY = "https://gw.example";

let homeDir: string;

beforeEach(async () => {
  homeDir = await createTempDir("dgpt-auth-session-", { cleanup: "manual" });
});

afterEach(async () => {
  await removeTempDir(homeDir);
});

function setup(
  options: {
    respond?: () => Response;
    env?: Record<string, string> | null;
    resolveProviderEnv?: () => NodeJS.ProcessEnv | null;
  } = {},
) {
  const emitted: SessionOutboundMessage[] = [];
  const logs: string[] = [];
  const calls: string[] = [];
  const env = options.env === undefined ? { DGPT_API_BASE_URL: GATEWAY } : options.env;
  const fetchImpl = vi.fn<typeof fetch>(
    async () => options.respond?.() ?? Response.json({ data: [{ id: "a" }] }),
  );
  const refreshSettingsSnapshot = vi.fn(async (_options?: { providers?: string[] }) => {
    calls.push("refresh");
  });
  const session = new DgptAuthSession({
    host: {
      emit: (message) => emitted.push(message),
      invalidateProviderAvailability: (provider) => calls.push(`invalidate ${provider}`),
    },
    providerSnapshotManager: {
      refreshSettingsSnapshot,
      resolveProviderEnv: options.resolveProviderEnv ?? (() => env),
    },
    logger: pino({ level: "trace" }, { write: (line: string) => logs.push(line) }),
    homeDir,
    fetchImpl,
  });
  return { session, emitted, logs, calls, refreshSettingsSnapshot, fetchImpl };
}

const setKey = (apiKey: string, validate?: boolean) => ({
  type: "dgpt.auth.set_api_key.request" as const,
  requestId: "set",
  apiKey,
  ...(validate === undefined ? {} : { validate }),
});

describe("DgptAuthSession", () => {
  test("reports the status and the gateway", async () => {
    const { session, emitted } = setup();
    await session.handleGetStatus({ type: "dgpt.auth.get_status.request", requestId: "status" });
    expect(emitted).toEqual([
      {
        type: "dgpt.auth.get_status.response",
        payload: {
          requestId: "status",
          configured: false,
          source: "none",
          keyHint: null,
          gatewayUrl: GATEWAY,
          error: null,
        },
      },
    ]);
  });

  test("still reports the key when the gateway setting is wrong", async () => {
    const { session, emitted } = setup({
      env: { DGPT_API_BASE_URL: "nonsense", DGPT_API_KEY: KEY },
    });
    await session.handleGetStatus({ type: "dgpt.auth.get_status.request", requestId: "status" });
    expect(emitted[0]).toHaveProperty("payload", {
      requestId: "status",
      configured: true,
      source: "env",
      keyHint: HINT,
      error: expect.stringContaining("DGPT_API_BASE_URL"),
    });
  });

  test("fails closed without fetching or touching disk when provider scope is unavailable or throws", async () => {
    const agentDir = path.join(homeDir, ".dgpt", "agent");
    await mkdir(agentDir, { recursive: true });
    await writeFile(
      path.join(agentDir, "auth.json"),
      JSON.stringify({ dgpt: { type: "api_key", key: KEY } }),
    );

    for (const resolveProviderEnv of [
      () => null,
      () => {
        throw new Error(`scope failure with ${KEY}`);
      },
    ]) {
      const { session, emitted, logs, fetchImpl } = setup({ resolveProviderEnv });
      await session.handleGetStatus({ type: "dgpt.auth.get_status.request", requestId: "s" });
      await session.handleSetApiKey(setKey("sk-dgpt-fedcba9876543210"));
      await session.handleClearApiKey({ type: "dgpt.auth.clear_api_key.request", requestId: "c" });

      expect(emitted[0]).toMatchObject({
        type: "dgpt.auth.get_status.response",
        payload: {
          configured: false,
          source: "none",
          error: expect.stringContaining("configuration is not available"),
        },
      });
      expect(emitted[1]).toMatchObject({
        type: "dgpt.auth.set_api_key.response",
        payload: {
          success: false,
          configured: false,
          source: "none",
          error: expect.stringContaining("configuration is not available"),
        },
      });
      expect(emitted[2]).toMatchObject({
        type: "dgpt.auth.clear_api_key.response",
        payload: {
          success: false,
          configured: false,
          source: "none",
          error: expect.stringContaining("configuration is not available"),
        },
      });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(JSON.stringify([emitted, logs])).not.toContain(KEY);
      expect(JSON.parse(await readFile(path.join(agentDir, "auth.json"), "utf8"))).toEqual({
        dgpt: { type: "api_key", key: KEY },
      });
    }
  });

  test("saves a key, then refreshes only the D:GPT models before answering", async () => {
    const { session, emitted, logs, calls, refreshSettingsSnapshot } = setup();
    refreshSettingsSnapshot.mockImplementation(async () => {
      expect(emitted).toEqual([]);
      calls.push("refresh");
    });
    await session.handleSetApiKey(setKey(KEY));
    expect(emitted).toEqual([
      {
        type: "dgpt.auth.set_api_key.response",
        payload: {
          requestId: "set",
          success: true,
          configured: true,
          source: "stored",
          keyHint: HINT,
          modelCount: 1,
          error: null,
        },
      },
    ]);
    expect(calls).toEqual(["invalidate dgpt", "refresh"]);
    expect(refreshSettingsSnapshot).toHaveBeenCalledWith({ providers: ["dgpt"] });
    expect(JSON.stringify([emitted, logs])).not.toContain(KEY);
  });

  test("enforces gateway verification even when an RPC caller passes validate=false", async () => {
    let accept = true;
    const { session, emitted, fetchImpl } = setup({
      respond: () =>
        accept ? Response.json({ data: [{ id: "a" }] }) : new Response("rejected", { status: 401 }),
    });
    await session.handleSetApiKey(setKey(KEY));
    accept = false;
    await session.handleSetApiKey(setKey("sk-dgpt-invalid999999", false));

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(emitted[1]).toMatchObject({
      type: "dgpt.auth.set_api_key.response",
      payload: {
        success: false,
        configured: true,
        source: "stored",
        keyHint: HINT,
        error: expect.stringContaining("did not accept"),
      },
    });
    const saved = JSON.parse(
      await readFile(path.join(homeDir, ".dgpt", "agent", "auth.json"), "utf8"),
    );
    expect(saved).toEqual({ dgpt: { type: "api_key", key: KEY } });
  });

  test("a rejected key answers with the reason, no refresh and no key in the logs", async () => {
    const { session, emitted, logs, calls } = setup({
      respond: () => new Response(`Unknown key ${KEY}`, { status: 401 }),
    });
    await session.handleSetApiKey(setKey(KEY));
    expect(emitted[0]).toMatchObject({
      payload: {
        success: false,
        configured: false,
        source: "none",
        error: expect.stringContaining("did not accept"),
      },
    });
    expect(calls).toEqual([]);
    expect(logs).toHaveLength(1);
    expect(JSON.stringify([emitted, logs])).not.toContain(KEY);
  });

  test("a failed refresh does not turn a saved key into a failure or leak keys in error fields", async () => {
    const { session, emitted, logs, refreshSettingsSnapshot } = setup();
    const leaked = Object.assign(new Error(`discovery failed for Bearer ${KEY}`), {
      code: "EREFRESH",
      cause: new Error(`inner cause ${KEY}`),
    });
    refreshSettingsSnapshot.mockRejectedValue(leaked);
    await session.handleSetApiKey(setKey(KEY));
    expect(emitted[0]).toMatchObject({ payload: { success: true, source: "stored" } });
    const serializedLogs = logs.join("");
    expect(serializedLogs).toContain("Failed to refresh D:GPT models");
    expect(serializedLogs).toContain("EREFRESH");
    expect(serializedLogs).not.toContain(KEY);
    expect(JSON.stringify(emitted)).not.toContain(KEY);
  });

  test("clears the key and refreshes the models", async () => {
    const { session, emitted, calls } = setup();
    await session.handleSetApiKey(setKey(KEY));
    calls.length = 0;
    await session.handleClearApiKey({
      type: "dgpt.auth.clear_api_key.request",
      requestId: "clear",
    });
    expect(emitted[1]).toEqual({
      type: "dgpt.auth.clear_api_key.response",
      payload: {
        requestId: "clear",
        success: true,
        configured: false,
        source: "none",
        keyHint: null,
        error: null,
      },
    });
    expect(calls).toEqual(["invalidate dgpt", "refresh"]);
  });

  test("answers with an error when the file is damaged", async () => {
    const agentDir = path.join(homeDir, ".dgpt", "agent");
    await mkdir(agentDir, { recursive: true });
    await writeFile(path.join(agentDir, "auth.json"), "{");
    const { session, emitted } = setup();
    await session.handleClearApiKey({
      type: "dgpt.auth.clear_api_key.request",
      requestId: "clear",
    });
    expect(emitted[0]).toMatchObject({
      payload: {
        success: false,
        error: expect.stringContaining("is damaged"),
      },
    });
    expect(await readFile(path.join(agentDir, "auth.json"), "utf8")).toBe("{");
  });
});
