import { PRIMARY_AGENT_PROVIDER_ID } from "@getpaseo/protocol/dgpt-product";
import type { TFunction } from "i18next";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { DgptApiKeyFormSnapshot, DgptAuthSource } from "./dgpt-api-key-form";
import { useDgptApiKeySetup, type DgptApiKeySetup } from "./use-dgpt-api-key-setup";

export type DgptApiKeySectionProps =
  | { mode: "settings"; serverId: string }
  | {
      mode: "onboarding";
      serverId: string;
      /** Setup's own form, so its footer can save the key. */
      setup: DgptApiKeySetup;
      onSubmit: () => void;
    };

/** The host's D:GPT API key: whether it has one, and the field that sets it. */
export function DgptApiKeySection(props: DgptApiKeySectionProps) {
  if (props.mode === "settings") return <SettingsApiKey serverId={props.serverId} />;
  return <OnboardingApiKey {...props} />;
}

function OnboardingApiKey({
  serverId,
  setup,
  onSubmit,
}: Omit<Extract<DgptApiKeySectionProps, { mode: "onboarding" }>, "mode">) {
  const modelCount = useDgptModelCount(serverId);
  return (
    <View style={styles.stack}>
      <DgptApiKeyPanel setup={setup} modelCount={modelCount} onSubmit={onSubmit} />
    </View>
  );
}

function SettingsApiKey({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const setup = useDgptApiKeySetup(serverId);
  const modelCount = useDgptModelCount(serverId);
  const { submit } = setup;
  const handleSubmit = useCallback(() => void submit(), [submit]);
  return (
    <SettingsSection title={t("dgpt.apiKey.section")} testID="dgpt-api-key-section">
      <DgptApiKeyPanel
        setup={setup}
        modelCount={modelCount}
        onSubmit={handleSubmit}
        showSaveButton
      />
    </SettingsSection>
  );
}

/** Null while the host has not listed the models yet. */
function useDgptModelCount(serverId: string): number | null {
  const { entries } = useProvidersSnapshot(serverId);
  const entry = entries?.find((candidate) => candidate.provider === PRIMARY_AGENT_PROVIDER_ID);
  return entry?.status === "ready" ? (entry.models?.length ?? 0) : null;
}

export interface DgptApiKeyPanelProps {
  setup: DgptApiKeySetup;
  modelCount: number | null;
  onSubmit: () => void;
  /** Off in setup, whose footer has the one primary button. */
  showSaveButton?: boolean;
}

export function DgptApiKeyPanel({
  setup,
  modelCount,
  onSubmit,
  showSaveButton = false,
}: DgptApiKeyPanelProps) {
  const { t } = useTranslation();
  const { snapshot, setDraftKey, hasDraftKey, isBusy } = setup;
  const { inlineError } = snapshot;

  if (snapshot.loadState === "unsupported") {
    return (
      <SettingsCard testID="dgpt-api-key-unsupported">
        <SettingsRow label={t("dgpt.apiKey.status")} hint={t("dgpt.apiKey.unsupported")} />
      </SettingsCard>
    );
  }

  const fieldLabel =
    snapshot.source === "stored" ? t("dgpt.apiKey.replaceField") : t("dgpt.apiKey.field");
  return (
    <>
      <SettingsCard testID="dgpt-api-key-status">
        <StatusRow setup={setup} modelCount={modelCount} />
        {snapshot.loadState === "ready" && !snapshot.configured && snapshot.gatewayUrl ? (
          <SettingsRow label={t("dgpt.apiKey.gateway")} hint={snapshot.gatewayUrl} />
        ) : null}
      </SettingsCard>
      <Field label={fieldLabel} hint={describeFeedback(snapshot, t)} testID="dgpt-api-key-field">
        <FormTextInput
          initialValue={snapshot.draftKey}
          resetKey={snapshot.resetKey}
          onChangeText={setDraftKey}
          onSubmitEditing={onSubmit}
          editable={!isBusy}
          invalid={Boolean(inlineError)}
          secureTextEntry
          revealable
          clearable
          monospace
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          placeholder="sk-dgpt-..."
          accessibilityLabel={fieldLabel}
          revealAccessibilityLabel={t("dgpt.apiKey.show")}
          hideAccessibilityLabel={t("dgpt.apiKey.hide")}
          clearAccessibilityLabel={t("dgpt.apiKey.clearInput")}
          testID="dgpt-api-key-input"
        />
      </Field>
      {inlineError ? (
        <Alert
          variant="error"
          title={t(`dgpt.apiKey.errors.${inlineError.code}`)}
          description={inlineError.detail ?? undefined}
          testID="dgpt-api-key-error"
        />
      ) : null}
      {showSaveButton ? (
        <View style={styles.actions}>
          <Button
            variant="default"
            onPress={onSubmit}
            disabled={!hasDraftKey || isBusy}
            loading={snapshot.busy === "saving"}
            testID="dgpt-api-key-save"
          >
            {snapshot.busy === "saving" ? t("dgpt.apiKey.verifying") : t("dgpt.apiKey.save")}
          </Button>
        </View>
      ) : null}
    </>
  );
}

const BADGE_VARIANTS: Record<DgptAuthSource, StatusBadgeVariant> = {
  stored: "success",
  env: "success",
  none: "warning",
};

function StatusRow({ setup, modelCount }: { setup: DgptApiKeySetup; modelCount: number | null }) {
  const { t } = useTranslation();
  const { snapshot, isBusy, load, clear } = setup;
  const { loadState, source } = snapshot;
  const badge = useMemo(
    () =>
      loadState === "ready" ? (
        <StatusBadge
          size="xs"
          variant={BADGE_VARIANTS[source]}
          label={t(`dgpt.apiKey.badges.${source}`)}
          testID={`dgpt-api-key-badge-${source}`}
        />
      ) : undefined,
    [loadState, source, t],
  );
  const handleRetry = useCallback(() => void load(), [load]);
  const handleRemove = useCallback(() => {
    void (async () => {
      const confirmed = await confirmDialog({
        title: t("dgpt.apiKey.removeTitle"),
        message: t("dgpt.apiKey.removeMessage"),
        confirmLabel: t("dgpt.apiKey.remove"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      });
      if (confirmed) await clear();
    })();
  }, [clear, t]);

  if (loadState === "error") {
    return (
      <SettingsRow
        label={t("dgpt.apiKey.status")}
        hint={snapshot.loadError ?? t("dgpt.apiKey.loadFailed")}
        hintStatus="error"
      >
        <Button variant="outline" onPress={handleRetry} disabled={isBusy}>
          {t("dgpt.apiKey.retry")}
        </Button>
      </SettingsRow>
    );
  }
  if (loadState !== "ready") {
    return <SettingsRow label={t("dgpt.apiKey.status")} hintStatus="pending" />;
  }
  const removing = snapshot.busy === "clearing";
  return (
    <SettingsRow
      label={t("dgpt.apiKey.status")}
      labelAccessory={badge}
      hint={describeStatus(snapshot, modelCount, t)}
    >
      {source === "stored" ? (
        <Button
          variant="outline"
          onPress={handleRemove}
          disabled={isBusy}
          loading={removing}
          testID="dgpt-api-key-remove"
        >
          {removing ? t("dgpt.apiKey.removing") : t("dgpt.apiKey.remove")}
        </Button>
      ) : null}
    </SettingsRow>
  );
}

/** Where the host saves a key: the file the `dgpt` command reads and writes itself. */
const AUTH_FILE = "~/.dgpt/agent/auth.json";

function describeStatus(
  { source, keyHint, lastSavedModelCount }: DgptApiKeyFormSnapshot,
  listedModelCount: number | null,
  t: TFunction,
): string {
  if (source === "none") return t("dgpt.apiKey.getKey");
  // The check that saved the key counts what the gateway offers, which can differ from what D:GPT
  // lists, so it only stands in until the list is here.
  const modelCount = listedModelCount ?? lastSavedModelCount;
  const models = modelCount === null ? null : describeModelCount(modelCount, t);
  const facts = [keyHint, models].filter(Boolean).join(" · ");
  return [facts, source === "env" ? t("dgpt.apiKey.envHint", { path: AUTH_FILE }) : null]
    .filter(Boolean)
    .join("\n");
}

function describeFeedback(
  { feedbackMessage }: DgptApiKeyFormSnapshot,
  t: TFunction,
): string | undefined {
  if (feedbackMessage === "saved") return t("dgpt.apiKey.saved");
  if (feedbackMessage === "cleared") return t("dgpt.apiKey.removed");
  return undefined;
}

function describeModelCount(count: number, t: TFunction): string {
  if (count === 0) return t("dgpt.apiKey.noModels");
  return count === 1
    ? t("settings.providers.models.one")
    : t("settings.providers.models.many", { count });
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    gap: theme.spacing[4],
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
}));
