import { describe, expect, it } from "vitest";
import {
  createDgptApiKeyForm,
  type DgptApiKeyForm,
  type DgptAuthClient,
} from "./dgpt-api-key-form";

type Status = Awaited<ReturnType<DgptAuthClient["getDgptAuthStatus"]>>;
type SetResult = Awaited<ReturnType<DgptAuthClient["setDgptApiKey"]>>;
type ClearResult = Awaited<ReturnType<DgptAuthClient["clearDgptApiKey"]>>;

interface Pending<T> {
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

/** A host that answers each request only when the test says so. */
class ManualHost implements DgptAuthClient {
  readonly reads: Pending<Status>[] = [];
  readonly saves: (Pending<SetResult> & { apiKey: string })[] = [];
  readonly clears: Pending<ClearResult>[] = [];

  getDgptAuthStatus = () =>
    new Promise<Status>((resolve, reject) => this.reads.push({ resolve, reject }));
  setDgptApiKey = (apiKey: string) =>
    new Promise<SetResult>((resolve, reject) => this.saves.push({ resolve, reject, apiKey }));
  clearDgptApiKey = () =>
    new Promise<ClearResult>((resolve, reject) => this.clears.push({ resolve, reject }));
}

const NONE: Status = {
  requestId: "r",
  configured: false,
  source: "none",
  keyHint: null,
  gatewayUrl: "https://gateway.example",
  error: null,
};
const STORED: Status = { ...NONE, configured: true, source: "stored", keyHint: "sk-dgpt-…old1" };
const SAVED: SetResult = {
  requestId: "r",
  success: true,
  configured: true,
  source: "stored",
  keyHint: "sk-dgpt-…new1",
  modelCount: 12,
  error: null,
};
const REJECTED: SetResult = {
  requestId: "r",
  success: false,
  configured: false,
  source: "none",
  keyHint: null,
  error: "The gateway rejected this key",
};

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function openReady(status: Status = NONE) {
  const host = new ManualHost();
  const form = createDgptApiKeyForm();
  form.setHost({ client: host, connected: true, supported: true });
  host.reads[0].resolve(status);
  await settle();
  return { host, form };
}

function type(form: DgptApiKeyForm, value: string) {
  form.setDraftKey(value);
}

describe("D:GPT API key form", () => {
  it("reads the status once the host is connected and says it supports it", async () => {
    const host = new ManualHost();
    const form = createDgptApiKeyForm();
    form.setHost({ client: host, connected: false, supported: null });
    expect(form.getSnapshot().loadState).toBe("idle");
    expect(host.reads).toHaveLength(0);

    form.setHost({ client: host, connected: true, supported: true });
    expect(form.getSnapshot().loadState).toBe("loading");
    host.reads[0].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({
      loadState: "ready",
      configured: true,
      source: "stored",
      keyHint: "sk-dgpt-…old1",
      gatewayUrl: "https://gateway.example",
    });
  });

  it("asks an unsupported host nothing, and holds no typed key for it", async () => {
    const { host, form } = await openReady();
    type(form, "sk-dgpt-a");
    form.setHost({ client: host, connected: true, supported: false });
    expect(form.getSnapshot()).toMatchObject({ loadState: "unsupported", hasDraftKey: false });
    expect(host.reads).toHaveLength(1);

    form.setHost({ client: host, connected: true, supported: true });
    expect(form.getSnapshot().loadState).toBe("loading");
  });

  it("reports a status the host could not read, and reads it again on request", async () => {
    const host = new ManualHost();
    const form = createDgptApiKeyForm();
    form.setHost({ client: host, connected: true, supported: true });
    host.reads[0].resolve({ ...NONE, error: "auth.json is not valid" });
    await settle();
    expect(form.getSnapshot()).toMatchObject({
      loadState: "error",
      loadError: "auth.json is not valid",
    });

    void form.load();
    host.reads[1].reject(new Error("timed out"));
    await settle();
    expect(form.getSnapshot()).toMatchObject({ loadState: "error", loadError: "timed out" });

    void form.load();
    host.reads[2].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({ loadState: "ready", loadError: null });
  });

  it("does not send an empty or blank key", async () => {
    const { host, form } = await openReady();
    for (const value of ["", "   \n"]) {
      type(form, value);
      expect(form.getSnapshot().hasDraftKey).toBe(false);
      expect(await form.submit()).toBe(false);
      expect(form.getSnapshot().inlineError).toEqual({ code: "empty", detail: null });
    }
    expect(host.saves).toHaveLength(0);
  });

  it("saves the trimmed key, then empties the input once", async () => {
    const { host, form } = await openReady();
    type(form, "  sk-dgpt-new1 \n");
    const saving = form.submit();
    expect(form.getSnapshot()).toMatchObject({ busy: "saving", resetKey: 0 });
    expect(host.saves[0]).toMatchObject({ apiKey: "sk-dgpt-new1" });
    host.saves[0].resolve(SAVED);

    expect(await saving).toBe(true);
    expect(form.getSnapshot()).toMatchObject({
      busy: null,
      draftKey: "",
      hasDraftKey: false,
      resetKey: 1,
      configured: true,
      source: "stored",
      keyHint: "sk-dgpt-…new1",
      lastSavedModelCount: 12,
      feedbackMessage: "saved",
      inlineError: null,
    });
  });

  it("keeps the typed key and the saved one when the new key is rejected", async () => {
    const { host, form } = await openReady(STORED);
    type(form, "sk-dgpt-bad");
    const saving = form.submit();
    host.saves[0].resolve(REJECTED);

    expect(await saving).toBe(false);
    expect(form.getSnapshot()).toMatchObject({
      busy: null,
      draftKey: "sk-dgpt-bad",
      resetKey: 0,
      source: "stored",
      keyHint: "sk-dgpt-…old1",
      inlineError: { code: "saveFailed", detail: "The gateway rejected this key" },
    });

    type(form, "sk-dgpt-bad2");
    expect(form.getSnapshot().inlineError).toBeNull();
  });

  it("reads the status again after a save that never answered, since it may have worked", async () => {
    const { host, form } = await openReady();
    type(form, "sk-dgpt-new1");
    const saving = form.submit();
    host.saves[0].reject(new Error("timed out"));
    expect(await saving).toBe(false);
    expect(form.getSnapshot()).toMatchObject({
      draftKey: "sk-dgpt-new1",
      inlineError: { code: "saveFailed", detail: "timed out" },
    });

    host.reads[1].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({
      source: "stored",
      inlineError: { code: "saveFailed" },
    });
  });

  it.each(["env", "none"] as const)("shows %s as the source after removing", async (source) => {
    const { host, form } = await openReady(STORED);
    const clearing = form.clear();
    expect(form.getSnapshot().busy).toBe("clearing");
    const configured = source === "env";
    host.clears[0].resolve({ requestId: "r", success: true, configured, source, error: null });

    expect(await clearing).toBe(true);
    expect(form.getSnapshot()).toMatchObject({
      busy: null,
      configured,
      source,
      keyHint: null,
      feedbackMessage: "cleared",
    });
  });

  it("keeps the saved key on screen when removing fails", async () => {
    const { host, form } = await openReady(STORED);
    const refused = form.clear();
    host.clears[0].resolve({
      requestId: "r",
      success: false,
      configured: true,
      source: "stored",
      error: "auth.json is read-only",
    });
    expect(await refused).toBe(false);
    expect(form.getSnapshot()).toMatchObject({
      source: "stored",
      inlineError: { code: "clearFailed", detail: "auth.json is read-only" },
    });

    const lost = form.clear();
    host.clears[1].reject(new Error("disconnected"));
    expect(await lost).toBe(false);
    expect(form.getSnapshot().inlineError).toEqual({ code: "clearFailed", detail: "disconnected" });
  });

  it("ignores a status read that answers after a newer read or save", async () => {
    const { host, form } = await openReady();
    void form.load();
    void form.load();
    host.reads[2].resolve(STORED);
    await settle();
    host.reads[1].resolve(NONE);
    await settle();
    expect(form.getSnapshot().source).toBe("stored");

    void form.load();
    type(form, "sk-dgpt-new1");
    const saving = form.submit();
    host.saves[0].resolve(SAVED);
    await saving;
    host.reads[3].resolve(NONE);
    await settle();
    expect(form.getSnapshot()).toMatchObject({ source: "stored", keyHint: "sk-dgpt-…new1" });
  });

  it("recovers the status when a rejected save overtook the first read", async () => {
    const host = new ManualHost();
    const form = createDgptApiKeyForm();
    form.setHost({ client: host, connected: true, supported: true });
    type(form, "sk-dgpt-bad");
    const saving = form.submit();
    host.reads[0].resolve(STORED);
    host.saves[0].resolve(REJECTED);
    await saving;
    host.reads[1].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({ loadState: "ready", source: "stored" });
  });

  it("runs one change at a time", async () => {
    const { host, form } = await openReady(STORED);
    type(form, "sk-dgpt-new1");
    const saving = form.submit();
    expect(await form.submit()).toBe(false);
    expect(await form.clear()).toBe(false);
    type(form, "sk-dgpt-other");
    void form.load();
    expect(host.saves).toHaveLength(1);
    expect(host.clears).toHaveLength(0);
    expect(host.reads).toHaveLength(1);
    expect(form.getSnapshot().draftKey).toBe("sk-dgpt-new1");
    host.saves[0].resolve(SAVED);
    expect(await saving).toBe(true);

    const clearing = form.clear();
    type(form, "sk-dgpt-x");
    expect(await form.submit()).toBe(false);
    host.clears[0].reject(new Error("no"));
    expect(await clearing).toBe(false);
  });

  it("gives up on a save when its connection is replaced, and drops its late answer", async () => {
    const { host, form } = await openReady();
    type(form, "sk-dgpt-new1");
    const saving = form.submit();
    const next = new ManualHost();
    form.setHost({ client: next, connected: true, supported: true });
    expect(form.getSnapshot()).toMatchObject({
      busy: null,
      draftKey: "sk-dgpt-new1",
      inlineError: { code: "saveFailed" },
    });

    host.saves[0].resolve(SAVED);
    expect(await saving).toBe(false);
    expect(form.getSnapshot()).toMatchObject({ draftKey: "sk-dgpt-new1", resetKey: 0 });
    next.reads[0].resolve(STORED);
    await settle();
    expect(form.getSnapshot().source).toBe("stored");
  });

  it("drops a stale status read after disconnecting and preserves typed input", async () => {
    const host = new ManualHost();
    const form = createDgptApiKeyForm();
    form.setHost({ client: host, connected: true, supported: true });
    type(form, "sk-dgpt-draft");
    expect(form.getSnapshot().loadState).toBe("loading");

    form.setHost({ client: null, connected: false, supported: null });
    expect(form.getSnapshot()).toMatchObject({ loadState: "idle", draftKey: "sk-dgpt-draft" });

    host.reads[0].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({
      loadState: "idle",
      configured: false,
      keyHint: null,
      draftKey: "sk-dgpt-draft",
    });
  });

  it("drops an in-flight mutation when the same client disconnects, then reloads on reconnect", async () => {
    const { host, form } = await openReady(NONE);
    type(form, "sk-dgpt-new1");
    const saving = form.submit();

    form.setHost({ client: host, connected: false, supported: true });
    expect(form.getSnapshot()).toMatchObject({
      busy: null,
      draftKey: "sk-dgpt-new1",
      inlineError: { code: "saveFailed" },
    });

    host.saves[0].resolve(SAVED);
    expect(await saving).toBe(false);
    expect(form.getSnapshot()).toMatchObject({ draftKey: "sk-dgpt-new1", resetKey: 0 });

    form.setHost({ client: host, connected: true, supported: true });
    host.reads[1].resolve(STORED);
    await settle();
    expect(form.getSnapshot()).toMatchObject({
      loadState: "ready",
      source: "stored",
      draftKey: "sk-dgpt-new1",
    });
  });

  it("says the host is offline instead of sending to it", async () => {
    const { host, form } = await openReady(STORED);
    form.setHost({ client: host, connected: false, supported: true });
    type(form, "sk-dgpt-new1");
    expect(await form.submit()).toBe(false);
    expect(form.getSnapshot().inlineError?.code).toBe("offline");
    expect(await form.clear()).toBe(false);
    expect(host.saves).toHaveLength(0);
    expect(host.clears).toHaveLength(0);
  });

  it("notifies subscribers until they leave", async () => {
    const { form } = await openReady();
    let changes = 0;
    const leave = form.subscribe(() => (changes += 1));
    type(form, "a");
    leave();
    type(form, "b");
    expect(changes).toBe(1);
  });
});
