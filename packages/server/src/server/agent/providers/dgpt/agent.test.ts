import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { FakePi } from "../pi/test-utils/fake-pi.js";
import { DgptAgentClient } from "./agent.js";

let root: string;
let cwd: string;

beforeEach(async () => {
  root = await createTempDir("dgpt-agent-", { cleanup: "manual" });
  cwd = path.join(root, "workspace");
  await mkdir(cwd);
  vi.stubEnv("HOME", root);
  vi.stubEnv("USERPROFILE", root);
  for (const name of [
    "DGPT_CODING_AGENT_DIR",
    "DGPT_CODING_AGENT_SESSION_DIR",
    "PI_CODING_AGENT_DIR",
    "PI_CODING_AGENT_SESSION_DIR",
  ]) {
    vi.stubEnv(name, undefined);
  }
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await removeTempDir(root);
});

function createClient(env?: Record<string, string>, resolveBinary = () => process.execPath) {
  return new DgptAgentClient({
    logger: createTestLogger(),
    runtime: new FakePi(),
    runtimeSettings: env && { env },
    resolveBinary,
  });
}

async function writeSession(dir: string, prompt: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const lines = [
    { type: "session", version: 3, id: prompt, timestamp: "2026-01-02T00:00:00.000Z", cwd },
    {
      type: "message",
      id: "entry-1",
      timestamp: "2026-01-02T00:00:01.000Z",
      message: { role: "user", content: prompt },
    },
  ];
  await writeFile(
    path.join(dir, `${prompt}.jsonl`),
    lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
  );
}

async function listTitles(client: DgptAgentClient): Promise<Array<string | null | undefined>> {
  return (await client.listImportableSessions({ cwd })).map((session) => session.title);
}

describe("DgptAgentClient", () => {
  test("is the dgpt provider and runs sessions over Pi's protocol", async () => {
    const pi = new FakePi();
    const client = new DgptAgentClient({ logger: createTestLogger(), runtime: pi });
    const session = await client.createSession({ provider: "dgpt", cwd });
    expect(client.provider).toBe("dgpt");
    expect(session.provider).toBe("dgpt");
    expect(pi.recordedLaunches).toHaveLength(1);
    await session.close();
  });

  test("lists sessions from ~/.dgpt and never from Pi's folders", async () => {
    await writeSession(path.join(root, ".dgpt", "agent", "sessions"), "dgpt-home");
    await writeSession(path.join(root, ".pi", "agent", "sessions"), "pi-home");
    await writeSession(path.join(root, "pi-env"), "pi-env");
    vi.stubEnv("PI_CODING_AGENT_SESSION_DIR", path.join(root, "pi-env"));
    vi.stubEnv("PI_CODING_AGENT_DIR", path.join(root, ".pi", "agent"));
    expect(await listTitles(createClient())).toEqual(["dgpt-home"]);
  });

  test("follows DGPT_CODING_AGENT_DIR and DGPT_CODING_AGENT_SESSION_DIR", async () => {
    await writeSession(path.join(root, "agent-dir", "sessions"), "agent-dir");
    await writeSession(path.join(root, "session-dir"), "session-dir");
    const agentDir = { DGPT_CODING_AGENT_DIR: path.join(root, "agent-dir") };
    expect(await listTitles(createClient(agentDir))).toEqual(["agent-dir"]);
    expect(
      await listTitles(
        createClient({
          ...agentDir,
          DGPT_CODING_AGENT_SESSION_DIR: path.join(root, "session-dir"),
        }),
      ),
    ).toEqual(["session-dir"]);
  });

  test("reports the installed version without asking the network for updates", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchImpl);
    const { installation } = createClient();
    expect(installation?.update).toBeUndefined();
    expect(installation?.checkForUpdates).toBeUndefined();
    expect(JSON.stringify(installation)).not.toContain("pi.dev");
    await expect(
      installation?.inspect?.({ signal: new AbortController().signal }),
    ).resolves.toEqual({ status: "installed", version: process.version });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("is unavailable when the binary is missing", async () => {
    const client = createClient(undefined, () => path.join(root, "missing", "dgpt"));
    await expect(client.isAvailable()).resolves.toBe(false);
    await expect(createClient().isAvailable()).resolves.toBe(true);
  });

  test("names D:GPT and its own auth file in diagnostics", async () => {
    const { diagnostic } = await createClient().getDiagnostic();
    expect(diagnostic).toContain("D:GPT");
    expect(diagnostic).toContain(path.join(root, ".dgpt", "agent", "auth.json"));
    expect(diagnostic).not.toMatch(/\bPi\b|\.pi\b|Paseo/);
  });
});
