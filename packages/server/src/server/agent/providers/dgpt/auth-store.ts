import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { writePrivateFileAtomic } from "../../../private-files.js";

// The key lives in the file the `dgpt` CLI reads and writes itself, so signing in here also signs
// in the CLI. Its rules are repeated below: `packages/coding-agent/src/core/auth-storage.ts` and
// `packages/ai/src/providers/dgpt-gateway.ts` in dgpt-cli.

const DGPT_AUTH_PROVIDER = "dgpt";
const DEFAULT_GATEWAY_URL = "https://gpt-gw.daegu.ac.kr";
const VALIDATION_TIMEOUT_MS = 15_000;
const MAX_API_KEY_LENGTH = 4096;
const MAX_MODEL_LIST_BYTES = 4 * 1024 * 1024;
const MASK = "••••";
const MASK_PREFIX_LENGTH = 8;

export type DgptAuthSource = "stored" | "env" | "none";

export interface DgptAuthStatus {
  configured: boolean;
  source: DgptAuthSource;
  keyHint: string | null;
}

export interface DgptAuthOptions {
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
}

export interface ValidateDgptApiKeyOptions {
  gatewayUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export type SetDgptApiKeyOptions = DgptAuthOptions & ValidateDgptApiKeyOptions;

export interface SetDgptApiKeyResult extends DgptAuthStatus {
  modelCount?: number;
}

/** An error whose message is safe to show and log: it never holds the key or the gateway URL. */
export class DgptAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DgptAuthError";
  }
}

export function resolveDgptAgentDir(options: DgptAuthOptions = {}): string {
  const homeDir = options.homeDir ?? homedir();
  const configured = (options.env ?? process.env).DGPT_CODING_AGENT_DIR?.trim();
  if (!configured) return path.join(homeDir, ".dgpt", "agent");
  if (configured === "~") return homeDir;
  if (configured.startsWith("~/")) return path.join(homeDir, configured.slice(2));
  return path.resolve(configured);
}

/**
 * The gateway root, without a trailing `/v1`. An invalid override throws instead of falling back:
 * the public gateway would receive a key meant for another host.
 */
export function resolveDgptGatewayUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.DGPT_API_BASE_URL;
  if (raw === undefined || raw.trim() === "") return DEFAULT_GATEWAY_URL;
  return normalizeGatewayUrl(raw);
}

function hasUnsafeGatewayChars(value: string): boolean {
  if (/\s/u.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x5c) return true;
  }
  return false;
}

function normalizeGatewayUrl(value: string): string {
  // Reject control chars, whitespace, backslashes, and malformed authorities (`https:///host`)
  // before URL parsing, because the WHATWG parser silently strips or normalizes them.
  if (hasUnsafeGatewayChars(value) || !/^https?:\/\/[^/?#\\]/i.test(value)) {
    throw new DgptAuthError(
      `DGPT_API_BASE_URL is not valid. Use an absolute http(s) URL such as ${DEFAULT_GATEWAY_URL}.`,
    );
  }
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !url.hostname) {
    throw new DgptAuthError(
      `DGPT_API_BASE_URL is not valid. Use an absolute http(s) URL such as ${DEFAULT_GATEWAY_URL}.`,
    );
  }
  if (value.includes("?") || value.includes("#")) {
    throw new DgptAuthError("DGPT_API_BASE_URL must not have a query or a fragment.");
  }
  // `fetch` refuses such URLs, and the gateway URL is shown to clients.
  if (url.username || url.password) {
    throw new DgptAuthError("DGPT_API_BASE_URL must not contain a user name or password.");
  }
  return `${url.origin}${url.pathname}`
    .replace(/\/+$/, "")
    .replace(/\/v1$/i, "")
    .replace(/\/+$/, "");
}

/** A hint that identifies a key without revealing it. Always hides at least half of what follows the prefix. */
export function maskDgptApiKey(key: string): string {
  if (key.length < 12) return MASK;
  const tailLength = Math.min(4, Math.floor((key.length - MASK_PREFIX_LENGTH) / 2));
  return `${key.slice(0, MASK_PREFIX_LENGTH)}${MASK}${key.slice(-tailLength)}`;
}

export async function readDgptAuthStatus(options: DgptAuthOptions = {}): Promise<DgptAuthStatus> {
  const env = options.env ?? process.env;
  // A damaged file holds no usable key. Saving a new key is what reports the damage.
  const entries = await readAuthFile(authFilePath(options)).catch(() => ({}));
  return describeAuth(entries, env);
}

/** Checks the key by listing the models it may use. */
export async function validateDgptApiKey(
  apiKey: string,
  options: ValidateDgptApiKeyOptions = {},
): Promise<{ modelCount: number }> {
  assertKeyFormat(apiKey);
  const gatewayUrl = options.gatewayUrl
    ? normalizeGatewayUrl(options.gatewayUrl)
    : resolveDgptGatewayUrl();
  const signal = AbortSignal.timeout(options.timeoutMs ?? VALIDATION_TIMEOUT_MS);
  let response: Response;
  let body: string;
  try {
    response = await (options.fetchImpl ?? fetch)(`${gatewayUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new DgptAuthError(describeHttpFailure(response.status));
    }
    body = await readBody(response);
  } catch (error) {
    if (error instanceof DgptAuthError) throw error;
    // The original error is dropped: `fetch` can quote the header or the URL in it.
    throw new DgptAuthError(
      signal.aborted
        ? "The D:GPT server did not answer in time. Try again."
        : "Could not reach the D:GPT server. Check the network connection and try again.",
    );
  }
  return { modelCount: countModels(body) };
}

/** Saves a key. A key that fails the check never replaces the one already saved. */
export async function setDgptApiKey(
  rawKey: string,
  options: SetDgptApiKeyOptions = {},
): Promise<SetDgptApiKeyResult> {
  const env = options.env ?? process.env;
  const apiKey = rawKey.trim();
  assertKeyFormat(apiKey);
  const filePath = authFilePath(options);
  return runExclusive(filePath, async () => {
    const validated = await validateDgptApiKey(apiKey, {
      ...options,
      gatewayUrl: options.gatewayUrl ?? resolveDgptGatewayUrl(env),
    });
    const entries = await readAuthFile(filePath);
    const next = { ...entries, [DGPT_AUTH_PROVIDER]: { type: "api_key", key: apiKey } };
    await writeAuthFile(filePath, next);
    return { ...describeAuth(next, env), ...validated };
  });
}

/** Removes the saved key and leaves other providers' entries alone. */
export async function clearDgptApiKey(options: DgptAuthOptions = {}): Promise<DgptAuthStatus> {
  const env = options.env ?? process.env;
  const filePath = authFilePath(options);
  return runExclusive(filePath, async () => {
    const entries = await readAuthFile(filePath);
    if (!Object.hasOwn(entries, DGPT_AUTH_PROVIDER)) return describeAuth(entries, env);
    const { [DGPT_AUTH_PROVIDER]: _removed, ...rest } = entries;
    await writeAuthFile(filePath, rest);
    return describeAuth(rest, env);
  });
}

function authFilePath(options: DgptAuthOptions): string {
  return path.join(resolveDgptAgentDir(options), "auth.json");
}

function describeAuth(entries: Record<string, unknown>, env: NodeJS.ProcessEnv): DgptAuthStatus {
  const stored = StoredKeySchema.safeParse(
    Object.hasOwn(entries, DGPT_AUTH_PROVIDER) ? entries[DGPT_AUTH_PROVIDER] : undefined,
  );
  if (stored.success) {
    return { configured: true, source: "stored", keyHint: maskDgptApiKey(stored.data.key) };
  }
  const envKey = env.DGPT_API_KEY?.trim();
  return envKey
    ? { configured: true, source: "env", keyHint: maskDgptApiKey(envKey) }
    : { configured: false, source: "none", keyHint: null };
}

const StoredKeySchema = z.object({ type: z.literal("api_key"), key: z.string().trim().min(1) });

/**
 * Printable ASCII only, which is what an HTTP header takes. The CLI runs a stored value that starts
 * with `!` as a shell command and expands `$NAME`, so a key must not contain either.
 */
function assertKeyFormat(apiKey: string): void {
  if (!apiKey.trim()) throw new DgptAuthError("Enter a D:GPT API key.");
  if (
    apiKey.length > MAX_API_KEY_LENGTH ||
    !/^[\x21-\x7e]+$/.test(apiKey) ||
    apiKey.startsWith("!") ||
    apiKey.includes("$")
  ) {
    throw new DgptAuthError("This is not a valid D:GPT API key. Copy the whole key and try again.");
  }
}

function describeHttpFailure(status: number): string {
  if (status === 401 || status === 403) {
    return "D:GPT did not accept this API key. Check the key and try again.";
  }
  if (status === 429) {
    return "This D:GPT API key has reached its quota or rate limit. Try again later.";
  }
  return `The D:GPT server answered with an error (HTTP ${status}). Try again later.`;
}

async function readBody(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_MODEL_LIST_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw unexpectedModelList();
    }
    chunks.push(value);
  }
}

const ModelListSchema = z.union([z.array(z.unknown()), z.object({ data: z.array(z.unknown()) })]);
const ListedModelSchema = z.object({ id: z.string().trim().min(1) });

function countModels(body: string): number {
  const parsed = ModelListSchema.safeParse(parseJson(body));
  if (!parsed.success) throw unexpectedModelList();
  const listed = Array.isArray(parsed.data) ? parsed.data : parsed.data.data;
  const modelCount = listed.filter((model) => ListedModelSchema.safeParse(model).success).length;
  // An empty list is a real answer: the key may use no model.
  if (listed.length > 0 && modelCount === 0) throw unexpectedModelList();
  return modelCount;
}

function unexpectedModelList(): DgptAuthError {
  return new DgptAuthError("The D:GPT server sent a model list that could not be read.");
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function readAuthFile(filePath: string): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw fileError("Could not read", filePath, error);
  }
  const content = text.replace(/^\uFEFF/, "").trim();
  if (!content) return {};
  const parsed = parseJson(content);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    // Starting over would drop other providers' credentials that a person could still recover.
    throw new DgptAuthError(`${filePath} is damaged. Fix or delete it, then try again.`);
  }
  return parsed as Record<string, unknown>;
}

async function writeAuthFile(filePath: string, entries: Record<string, unknown>): Promise<void> {
  try {
    await writePrivateFileAtomic(filePath, `${JSON.stringify(entries, null, 2)}\n`);
  } catch (error) {
    throw fileError("Could not save", filePath, error);
  }
}

function fileError(action: string, filePath: string, error: unknown): DgptAuthError {
  const code = (error as NodeJS.ErrnoException).code;
  return new DgptAuthError(`${action} ${filePath}${code ? ` (${code})` : ""}.`);
}

const pendingChanges = new Map<string, Promise<unknown>>();

/** Runs changes to one file in the order they were asked for, whichever client asks. */
async function runExclusive<T>(filePath: string, change: () => Promise<T>): Promise<T> {
  const previous = pendingChanges.get(filePath) ?? Promise.resolve();
  const current = previous.then(change, change);
  pendingChanges.set(filePath, current);
  try {
    return await current;
  } finally {
    if (pendingChanges.get(filePath) === current) pendingChanges.delete(filePath);
  }
}
