import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { expect, test } from "vitest";
import { createTempDir } from "../../../test-utils/temp-dir.js";
import { DaemonClient } from "../../test-utils/daemon-client.js";
import { createTestAgentClient } from "../../test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "../../test-utils/paseo-daemon.js";

const KEY = "sk-dgpt-0123456789abcdef";

test("a client checks, saves and removes the host's D:GPT API key", async () => {
  const agentDir = await createTempDir("dgpt-auth-e2e-");
  const gateway = createServer((request, response) => {
    const accepted = request.headers.authorization === `Bearer ${KEY}`;
    response.writeHead(accepted ? 200 : 401, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: [{ id: "model" }] }));
  });
  await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  const gatewayUrl = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;
  const daemon = await createTestPaseoDaemon({
    agentClients: { dgpt: createTestAgentClient("dgpt") },
    providerOverrides: {
      dgpt: {
        env: {
          DGPT_CODING_AGENT_DIR: agentDir,
          DGPT_API_BASE_URL: `${gatewayUrl}/v1`,
          DGPT_API_KEY: "",
        },
      },
    },
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  const readSaved = async () =>
    JSON.parse(await readFile(path.join(agentDir, "auth.json"), "utf8")) as unknown;
  try {
    await client.connect();
    expect(client.getLastServerInfoMessage()?.features?.dgptAuth).toBe(true);
    expect(await client.getDgptAuthStatus()).toMatchObject({ configured: false, gatewayUrl });

    expect(await client.setDgptApiKey("sk-dgpt-wrong")).toMatchObject({
      success: false,
      configured: false,
      error: expect.stringContaining("did not accept"),
    });
    expect(await client.setDgptApiKey(KEY)).toMatchObject({
      success: true,
      source: "stored",
      modelCount: 1,
      error: null,
    });
    expect(await readSaved()).toEqual({ dgpt: { type: "api_key", key: KEY } });

    expect(await client.clearDgptApiKey()).toMatchObject({ success: true, source: "none" });
    expect(await readSaved()).toEqual({});

    const { entries } = await client.getProvidersSnapshot({ cwd: agentDir });
    expect(entries.map((entry) => entry.provider)).toEqual(["dgpt"]);
  } finally {
    await client.close();
    await daemon.close();
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
}, 60_000);

test("a read-only principal can read masked status but cannot set or clear the key", async () => {
  const agentDir = await createTempDir("dgpt-auth-ro-e2e-");
  let gatewayHits = 0;
  const gateway = createServer((request, response) => {
    gatewayHits += 1;
    const accepted = request.headers.authorization === `Bearer ${KEY}`;
    response.writeHead(accepted ? 200 : 401, { "content-type": "application/json" });
    response.end(JSON.stringify({ data: [{ id: "model" }] }));
  });
  await new Promise<void>((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  const gatewayUrl = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;
  const daemon = await createTestPaseoDaemon({
    agentClients: { dgpt: createTestAgentClient("dgpt") },
    providerOverrides: {
      dgpt: {
        env: {
          DGPT_CODING_AGENT_DIR: agentDir,
          DGPT_API_BASE_URL: `${gatewayUrl}/v1`,
          DGPT_API_KEY: "",
        },
      },
    },
  });
  const owner = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  const reader = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    sessionPermissions: ["daemon.read"],
  });
  try {
    await Promise.all([owner.connect(), reader.connect()]);
    expect(await owner.setDgptApiKey(KEY)).toMatchObject({ success: true, source: "stored" });
    const hitsAfterOwnerSave = gatewayHits;

    const status = await reader.getDgptAuthStatus();
    expect(status).toMatchObject({
      configured: true,
      source: "stored",
      keyHint: "sk-dgpt-••••cdef",
      gatewayUrl,
      error: null,
    });
    expect(JSON.stringify(status)).not.toContain(KEY);

    await expect(reader.setDgptApiKey("sk-dgpt-fedcba9876543210")).rejects.toThrow();
    await expect(reader.clearDgptApiKey()).rejects.toThrow();
    expect(gatewayHits).toBe(hitsAfterOwnerSave);
    expect(JSON.parse(await readFile(path.join(agentDir, "auth.json"), "utf8"))).toEqual({
      dgpt: { type: "api_key", key: KEY },
    });
  } finally {
    await Promise.all([owner.close(), reader.close()]);
    await daemon.close();
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
}, 60_000);
