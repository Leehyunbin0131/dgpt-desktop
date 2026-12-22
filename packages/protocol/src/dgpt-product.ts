/** Which agents D:GPT Studio offers, for the places where Paseo's sources list all of theirs. */

export const PRIMARY_AGENT_PROVIDER_ID = "dgpt" as const;

/** Paseo's own providers. They stay in the sources and appear only when `config.json` enables them. */
export const HIDDEN_BUILTIN_PROVIDER_IDS: ReadonlySet<string> = new Set([
  "claude",
  "codex",
  "copilot",
  "opencode",
  "pi",
  "omp",
]);

export function isHiddenBuiltinProvider(providerId: string): boolean {
  return HIDDEN_BUILTIN_PROVIDER_IDS.has(providerId);
}
