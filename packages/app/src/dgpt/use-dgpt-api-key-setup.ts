import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useSupportsDgptAuth } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  createDgptApiKeyForm,
  type DgptApiKeyForm,
  type DgptApiKeyFormSnapshot,
} from "./dgpt-api-key-form";

export interface DgptApiKeySetup extends Pick<
  DgptApiKeyForm,
  "load" | "submit" | "clear" | "setDraftKey"
> {
  snapshot: DgptApiKeyFormSnapshot;
  hasDraftKey: boolean;
  isBusy: boolean;
  /**
   * Setup's Continue: saves the typed key, and resolves true when setup may move on. With nothing
   * typed there is nothing to save, so a user who has a key or wants to add it later moves on.
   */
  onOnboardingContinue: () => Promise<boolean>;
}

/** One host's D:GPT API key form. A different host gets a new form, with nothing carried over. */
export function useDgptApiKeySetup(serverId: string): DgptApiKeySetup {
  const [opened, setOpened] = useState(() => ({ serverId, form: createDgptApiKeyForm() }));
  if (opened.serverId !== serverId) setOpened({ serverId, form: createDgptApiKeyForm() });
  const { form } = opened;
  const snapshot = useSyncExternalStore(form.subscribe, form.getSnapshot, form.getSnapshot);

  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useSupportsDgptAuth(serverId);
  useEffect(() => {
    form.setHost({ client, connected, supported });
  }, [client, connected, form, supported]);

  const onOnboardingContinue = useCallback(
    () => (form.getSnapshot().hasDraftKey ? form.submit() : Promise.resolve(true)),
    [form],
  );

  return {
    snapshot,
    hasDraftKey: snapshot.hasDraftKey,
    isBusy: snapshot.busy !== null,
    load: form.load,
    submit: form.submit,
    clear: form.clear,
    setDraftKey: form.setDraftKey,
    onOnboardingContinue,
  };
}
