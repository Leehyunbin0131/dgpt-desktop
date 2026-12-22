import { useCallback } from "react";
import { HAS_MOBILE_APP } from "@getpaseo/protocol/brand";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getOnboardingModel } from "./internal/onboarding-instance";
import { useSetupHostServerId } from "./internal/use-setup-host";

/** Reopens setup on its first step. Null when there is no host to set up. */
export function useOpenOnboarding(): (() => void) | null {
  const serverId = useSetupHostServerId();
  const isCompact = useIsCompactFormFactor();
  const open = useCallback(() => {
    if (!serverId) return;
    getOnboardingModel().reopen(serverId, { includePhoneStep: HAS_MOBILE_APP && !isCompact });
  }, [isCompact, serverId]);
  return serverId ? open : null;
}
