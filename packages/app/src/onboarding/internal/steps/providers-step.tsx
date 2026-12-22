import { DgptApiKeySection } from "@/dgpt/dgpt-api-key-section";
import type { DgptApiKeySetup } from "@/dgpt/use-dgpt-api-key-setup";

/** D:GPT is the only agent, so this step takes its API key instead of listing providers. */
export function ProvidersStep({
  serverId,
  setup,
  onSubmit,
}: {
  serverId: string;
  setup: DgptApiKeySetup;
  /** Enter in the key field does what the footer's main button does. */
  onSubmit: () => void;
}) {
  return (
    <DgptApiKeySection mode="onboarding" serverId={serverId} setup={setup} onSubmit={onSubmit} />
  );
}
