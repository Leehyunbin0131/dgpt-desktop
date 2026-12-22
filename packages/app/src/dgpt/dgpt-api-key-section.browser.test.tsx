import React, { act, useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { createRoot, type Root } from "react-dom/client";
import { within } from "@testing-library/dom";
import { userEvent } from "vitest/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n as testI18n } from "@/i18n/i18next";
import {
  createDgptApiKeyForm,
  type DgptApiKeyForm,
  type DgptAuthClient,
  type DgptAuthSource,
} from "./dgpt-api-key-form";
import { DgptApiKeyPanel } from "./dgpt-api-key-section";

void testI18n;

// App sources compile against the classic JSX runtime, which expects React on the global.
beforeEach(() => vi.stubGlobal("React", React));

const mounted: { root: Root; container: HTMLDivElement }[] = [];
afterEach(() => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount());
    entry.container.remove();
  }
});

/** A host that accepts every key but `sk-dgpt-bad`. */
function createHost(initial: DgptAuthSource, fallback: DgptAuthSource = "none"): DgptAuthClient {
  let source = initial;
  const status = () => ({
    requestId: "r",
    configured: source !== "none",
    source,
    keyHint: source === "none" ? null : "sk-dgpt-••••abcd",
    error: null,
  });
  return {
    getDgptAuthStatus: async () => ({ ...status(), gatewayUrl: "https://gateway.example" }),
    setDgptApiKey: async (apiKey) => {
      if (apiKey === "sk-dgpt-bad") {
        return { ...status(), success: false, error: "D:GPT did not accept this API key." };
      }
      source = "stored";
      return { ...status(), success: true, modelCount: 12 };
    },
    clearDgptApiKey: async () => {
      source = fallback;
      return { ...status(), success: true };
    },
  };
}

function Harness({ form, settings }: { form: DgptApiKeyForm; settings: boolean }) {
  const snapshot = useSyncExternalStore(form.subscribe, form.getSnapshot);
  const [moves, setMoves] = useState(0);
  const onOnboardingContinue = form.submit;
  const setup = useMemo(
    () => ({
      ...form,
      snapshot,
      hasDraftKey: snapshot.hasDraftKey,
      isBusy: snapshot.busy !== null,
      onOnboardingContinue,
    }),
    [form, onOnboardingContinue, snapshot],
  );
  const submit = useCallback(() => {
    void form.submit().then((saved) => (saved ? setMoves((count) => count + 1) : undefined));
  }, [form]);
  return (
    <div style={HARNESS_STYLE}>
      <DgptApiKeyPanel
        setup={setup}
        modelCount={snapshot.configured ? 12 : 0}
        onSubmit={submit}
        showSaveButton={settings}
      />
      <span data-testid="moves">{moves}</span>
    </div>
  );
}
const HARNESS_STYLE = { width: 560, padding: 16, display: "grid", gap: 16 } as const;

async function mount(
  client: DgptAuthClient,
  options: { supported?: boolean; settings?: boolean } = {},
) {
  const form = createDgptApiKeyForm();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  await act(async () => {
    root.render(<Harness form={form} settings={options.settings ?? false} />);
    form.setHost({ client, connected: true, supported: options.supported ?? true });
  });
  const view = within(container);
  return { view, input: () => view.getByTestId<HTMLInputElement>("dgpt-api-key-input") };
}

describe("D:GPT API key panel", () => {
  it("in setup, says how to get a key and leaves the main button to the footer", async () => {
    const { view, input } = await mount(createHost("none"));
    expect(view.getByText("Not set")).toBeTruthy();
    expect(view.getByText(/API key page of the D:GPT portal/)).toBeTruthy();
    expect(view.getByText("https://gateway.example")).toBeTruthy();
    expect(view.queryByTestId("dgpt-api-key-save")).toBeNull();
    expect(input().type).toBe("password");
  });

  it("in setup, Enter saves the key, empties the field and moves on", async () => {
    const { view, input } = await mount(createHost("none"));
    await userEvent.type(input(), "sk-dgpt-good{Enter}");
    await vi.waitFor(() => expect(view.getByTestId("moves").textContent).toBe("1"));
    expect(input().value).toBe("");
    expect(view.getByText("Saved")).toBeTruthy();
    expect(view.getByText("API key verified and saved")).toBeTruthy();
    expect(view.getByText("sk-dgpt-••••abcd · 12 models")).toBeTruthy();
  });

  it("keeps a rejected key in the field, says why, and stays", async () => {
    const { view, input } = await mount(createHost("none"), { settings: true });
    const save = view.getByTestId<HTMLButtonElement>("dgpt-api-key-save");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await userEvent.type(input(), "sk-dgpt-bad");
    await userEvent.click(save);
    await vi.waitFor(() =>
      expect(view.getByText("D:GPT did not accept this API key.")).toBeTruthy(),
    );
    expect(input().value).toBe("sk-dgpt-bad");
    expect(view.getByTestId("moves").textContent).toBe("0");
  });

  it("removes a saved key only once confirmed, then shows the variable that still applies", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    const { view } = await mount(createHost("stored", "env"), { settings: true });
    await userEvent.click(view.getByTestId("dgpt-api-key-remove"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(view.getByText("Saved")).toBeTruthy();

    await userEvent.click(view.getByTestId("dgpt-api-key-remove"));
    await vi.waitFor(() => expect(view.getByText("Environment variable")).toBeTruthy());
    expect(view.getByText(/DGPT_API_KEY environment variable/)).toBeTruthy();
    expect(view.queryByTestId("dgpt-api-key-remove")).toBeNull();
    confirm.mockRestore();
  });

  it("asks for a host update instead of offering a field that cannot work", async () => {
    const { view } = await mount(createHost("none"), { supported: false });
    expect(view.getByText("Update this host to set its D:GPT API key here")).toBeTruthy();
    expect(view.queryByTestId("dgpt-api-key-input")).toBeNull();
  });
});
