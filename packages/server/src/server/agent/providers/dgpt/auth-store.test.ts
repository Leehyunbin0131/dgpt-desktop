import { chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";
import {
  clearDgptApiKey,
  maskDgptApiKey,
  readDgptAuthStatus,
  resolveDgptAgentDir,
  resolveDgptGatewayUrl,
  setDgptApiKey,
  validateDgptApiKey,
} from "./auth-store.js";

const KEY = "sk-dgpt-0123456789abcdef";
const HINT = "sk-dgpt-••••cdef";
const OTHER_KEY = "sk-dgpt-fedcba9876543210";

let homeDir: string;
let authFile: string;

beforeEach(async () => {
  homeDir = await createTempDir("dgpt-auth-", { cleanup: "manual" });
  authFile = path.join(homeDir, ".dgpt", "agent", "auth.json");
});

afterEach(async () => {
  await removeTempDir(homeDir);
});

function models(count = 2): Response {
  return Response.json({ data: Array.from({ length: count }, (_, i) => ({ id: `model-${i}` })) });
}

function answering(respond: () => Response | Promise<Response>) {
  return vi.fn<typeof fetch>(async () => respond());
}

async function writeAuth(content: string): Promise<void> {
  await mkdir(path.dirname(authFile), { recursive: true });
  await writeFile(authFile, content);
}

async function readAuth(): Promise<unknown> {
  return JSON.parse(await readFile(authFile, "utf8"));
}

async function failure(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (cause: unknown) => cause,
  );
  expect(error).toBeInstanceOf(Error);
  return (error as Error).message;
}

describe("resolveDgptAgentDir", () => {
  test("uses ~/.dgpt/agent unless DGPT_CODING_AGENT_DIR names another folder", () => {
    const at = (value?: string) =>
      resolveDgptAgentDir({ homeDir, env: value ? { DGPT_CODING_AGENT_DIR: value } : {} });
    expect(at()).toBe(path.join(homeDir, ".dgpt", "agent"));
    expect(at("  ")).toBe(path.join(homeDir, ".dgpt", "agent"));
    expect(at("~")).toBe(homeDir);
    expect(at("~/state")).toBe(path.join(homeDir, "state"));
    expect(at("/srv/dgpt")).toBe(path.resolve("/srv/dgpt"));
  });
});

describe("resolveDgptGatewayUrl", () => {
  test.each([
    [undefined, "https://gpt-gw.daegu.ac.kr"],
    ["  ", "https://gpt-gw.daegu.ac.kr"],
    ["https://gw.example/", "https://gw.example"],
    ["https://gw.example/v1/", "https://gw.example"],
    ["http://localhost:8080/proxy/v1", "http://localhost:8080/proxy"],
  ])("reads %j as %s", (value, expected) => {
    expect(resolveDgptGatewayUrl({ DGPT_API_BASE_URL: value })).toBe(expected);
  });

  test.each([
    "gw.example",
    "http:gw.example",
    "ftp://gw.example",
    "https://",
    "https:///host.example",
    "https://host\nname.example/v1",
    "https://host\tname.example/v1",
    "https://host.example/v1\n",
    "https://host.example/a\u00a0b",
    " https://host.example/v1",
    "https://host.example\\evil",
    "https://gw.example?a=1",
    "https://gw.example#part",
    "https://name:secret@gw.example",
  ])("refuses %j without repeating it", (value) => {
    expect(() => resolveDgptGatewayUrl({ DGPT_API_BASE_URL: value })).toThrow(/DGPT_API_BASE_URL/);
    expect(() => resolveDgptGatewayUrl({ DGPT_API_BASE_URL: value })).not.toThrow(/secret/);
  });

  test.each([
    "https:///host.example",
    "https://host\nname.example/v1",
    "https://host.example/v1\n",
    "https://host.example/a\u00a0b",
    "https://host.example\\evil",
  ])("refuses malformed gateway %j before issuing any fetch", async (gatewayUrl) => {
    const fetchImpl = answering(() => models());
    await expect(
      setDgptApiKey(KEY, { homeDir, env: { DGPT_API_BASE_URL: gatewayUrl }, fetchImpl }),
    ).rejects.toThrow(/DGPT_API_BASE_URL/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

test.each([
  [KEY, HINT],
  ["short", "••••"],
  ["12345678901", "••••"],
  ["123456789012", "12345678••••12"],
])("masks %s as %s", (key, expected) => {
  expect(maskDgptApiKey(key)).toBe(expected);
});

describe("readDgptAuthStatus", () => {
  test("prefers the saved key, then DGPT_API_KEY, then none", async () => {
    const env = { DGPT_API_KEY: OTHER_KEY };
    expect(await readDgptAuthStatus({ homeDir, env: {} })).toEqual({
      configured: false,
      source: "none",
      keyHint: null,
    });
    expect(await readDgptAuthStatus({ homeDir, env })).toEqual({
      configured: true,
      source: "env",
      keyHint: "sk-dgpt-••••3210",
    });
    await writeAuth(JSON.stringify({ dgpt: { type: "api_key", key: KEY } }));
    expect(await readDgptAuthStatus({ homeDir, env })).toEqual({
      configured: true,
      source: "stored",
      keyHint: HINT,
    });
  });

  test.each([
    "",
    "{",
    "[]",
    "null",
    '{"dgpt":null}',
    '{"dgpt":{"type":"oauth","key":"abc"}}',
    '{"dgpt":{"type":"api_key","key":" "}}',
    '{"dgpt":{"type":"api_key","key":42}}',
    '{"__proto__":{"dgpt":{"type":"api_key","key":"abc"}}}',
  ])("reads unusable content %s as no key", async (content) => {
    await writeAuth(content);
    expect(await readDgptAuthStatus({ homeDir, env: {} })).toMatchObject({ source: "none" });
  });
});

describe("validateDgptApiKey", () => {
  test("lists the models with the key as a bearer token", async () => {
    const fetchImpl = answering(() => models(3));
    await expect(
      validateDgptApiKey(KEY, { fetchImpl, gatewayUrl: "https://gw.example/v1" }),
    ).resolves.toEqual({ modelCount: 3 });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://gw.example/v1/models",
      expect.objectContaining({ headers: { Authorization: `Bearer ${KEY}` } }),
    );
  });

  test.each([
    ["a bare array", [{ id: "a" }], 1],
    ["an empty list", { data: [] }, 0],
    ["entries without an id", { data: [{ id: "a" }, { name: "b" }, null] }, 1],
  ])("counts models in %s", async (_name, body, modelCount) => {
    const fetchImpl = answering(() => Response.json(body));
    await expect(
      validateDgptApiKey(KEY, { fetchImpl, gatewayUrl: "https://gw.example" }),
    ).resolves.toEqual({ modelCount });
  });

  test.each([
    ["401", () => new Response(`bad ${KEY}`, { status: 401 }), /did not accept/],
    ["403", () => new Response(`bad ${KEY}`, { status: 403 }), /did not accept/],
    ["429", () => new Response(KEY, { status: 429 }), /quota or rate limit/],
    ["500", () => new Response(KEY, { status: 500 }), /HTTP 500/],
    [
      "a network failure",
      () => Promise.reject(new Error(`connect failed: Bearer ${KEY}`)),
      /Could not reach/,
    ],
    ["text", () => new Response(`<html>${KEY}</html>`), /could not be read/],
    ["another shape", () => Response.json({ models: [KEY] }), /could not be read/],
    ["no usable entry", () => Response.json({ data: [{ name: KEY }] }), /could not be read/],
    ["an oversized list", () => new Response("x".repeat(4 * 1024 * 1024 + 1)), /could not be read/],
  ])("explains %s without the key", async (_name, respond, expected) => {
    const message = await failure(
      validateDgptApiKey(KEY, { fetchImpl: answering(respond), gatewayUrl: "https://gw.example" }),
    );
    expect(message).toMatch(expected);
    expect(message).not.toContain(KEY);
  });

  test("gives up when the server does not answer", async () => {
    const fetchImpl: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    await expect(
      validateDgptApiKey(KEY, { fetchImpl, gatewayUrl: "https://gw.example", timeoutMs: 5 }),
    ).rejects.toThrow("did not answer in time");
  });
});

describe("setDgptApiKey", () => {
  test("saves the trimmed key and keeps other entries", async () => {
    const other = { type: "oauth", access: "token" };
    await writeAuth(
      `\uFEFF${JSON.stringify({ other, dgpt: { type: "api_key", key: OTHER_KEY } })}`,
    );
    await expect(
      setDgptApiKey(`  ${KEY}\n`, { homeDir, env: {}, fetchImpl: answering(() => models()) }),
    ).resolves.toEqual({ configured: true, source: "stored", keyHint: HINT, modelCount: 2 });
    expect(await readAuth()).toEqual({ other, dgpt: { type: "api_key", key: KEY } });
    expect(await readdir(path.dirname(authFile))).toEqual(["auth.json"]);
  });

  test.skipIf(process.platform === "win32")("keeps the file private to the user", async () => {
    await writeAuth("{}");
    await chmod(authFile, 0o644);
    await setDgptApiKey(KEY, { homeDir, env: {}, fetchImpl: answering(() => models()) });
    expect((await stat(authFile)).mode & 0o777).toBe(0o600);
  });

  test("checks the key against the gateway in the given environment", async () => {
    const fetchImpl = answering(() => models());
    await setDgptApiKey(KEY, {
      homeDir,
      env: { DGPT_API_BASE_URL: "https://gw.example/v1" },
      fetchImpl,
    });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://gw.example/v1/models");
  });

  test.each([
    ["empty", " "],
    ["a control character", `${KEY}\u0000x`],
    ["a line break", `${KEY}\r\nX-Header: 1`],
    ["a space", "sk dgpt"],
    ["non-ASCII text", "sk-열쇠"],
    ["a shell command", "!cat /etc/passwd"],
    ["a variable reference", "sk-$HOME"],
    ["an oversized value", "k".repeat(4097)],
  ])("refuses %s before it reaches the server or the disk", async (_name, key) => {
    const fetchImpl = answering(() => models());
    const message = await failure(setDgptApiKey(key, { homeDir, env: {}, fetchImpl }));
    expect(message).toMatch(/D:GPT API key/);
    expect(message.includes(key.trim()) && key.trim() !== "").toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(homeDir)).toEqual([]);
  });

  test("a rejected key leaves the saved one alone", async () => {
    await setDgptApiKey(KEY, { homeDir, env: {}, fetchImpl: answering(() => models()) });
    const fetchImpl = answering(() => new Response(null, { status: 401 }));
    await expect(setDgptApiKey(OTHER_KEY, { homeDir, env: {}, fetchImpl })).rejects.toThrow();
    expect(await readAuth()).toEqual({ dgpt: { type: "api_key", key: KEY } });
  });

  test("does not overwrite a damaged file", async () => {
    await writeAuth('{"other": ');
    const options = { homeDir, env: {}, fetchImpl: answering(() => models()) };
    await expect(setDgptApiKey(KEY, options)).rejects.toThrow("is damaged");
    await expect(clearDgptApiKey(options)).rejects.toThrow("is damaged");
    expect(await readFile(authFile, "utf8")).toBe('{"other": ');
  });

  test("overlapping changes apply in the order they were made, even after a failure", async () => {
    let release = () => {};
    const slow = answering(
      () => new Promise<Response>((resolve) => (release = () => resolve(models()))),
    );
    const options = { homeDir, env: {} };
    const first = setDgptApiKey(KEY, { ...options, fetchImpl: slow });
    const rejected = setDgptApiKey("sk-dgpt-rejected", {
      ...options,
      fetchImpl: answering(() => new Response(null, { status: 401 })),
    });
    const refused = expect(rejected).rejects.toThrow("did not accept");
    const last = setDgptApiKey(OTHER_KEY, { ...options, fetchImpl: answering(() => models()) });
    await vi.waitFor(() => expect(slow).toHaveBeenCalled());
    release();
    await Promise.all([first, refused, last]);
    expect(await readAuth()).toEqual({ dgpt: { type: "api_key", key: OTHER_KEY } });
  });
});

describe("clearDgptApiKey", () => {
  test("removes only the D:GPT entry and falls back to DGPT_API_KEY", async () => {
    const other = { type: "api_key", key: "other" };
    await writeAuth(JSON.stringify({ other, dgpt: { type: "api_key", key: KEY } }));
    await expect(
      clearDgptApiKey({ homeDir, env: { DGPT_API_KEY: OTHER_KEY } }),
    ).resolves.toMatchObject({ configured: true, source: "env" });
    expect(await readAuth()).toEqual({ other });
  });

  test("creates nothing when no key is saved", async () => {
    await expect(clearDgptApiKey({ homeDir, env: {} })).resolves.toMatchObject({ source: "none" });
    expect(await readdir(homeDir)).toEqual([]);
  });
});
