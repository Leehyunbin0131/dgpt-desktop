import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { isElectronRuntime, isElectronRuntimeMac } from "@/desktop/host";
import { useDesktopSettings } from "@/desktop/settings/desktop-settings";

/** Windows and Linux only: macOS keeps an app running without its windows by itself. */
export function hasKeepRunningOnCloseSetting(): boolean {
  return isElectronRuntime() && !isElectronRuntimeMac();
}

export function KeepRunningOnCloseRow() {
  const { t } = useTranslation();
  const { settings, isLoading, isSaving, updateSettings } = useDesktopSettings();

  const handleChange = useCallback(
    (keepRunningOnClose: boolean) => {
      void updateSettings({ window: { keepRunningOnClose } }).catch(() => {
        // useDesktopSettings owns the user-visible IPC error.
      });
    },
    [updateSettings],
  );

  return (
    <SettingsSwitch
      label={t("settings.general.keepRunningOnClose.label")}
      hint={t("settings.general.keepRunningOnClose.description")}
      value={settings.window.keepRunningOnClose}
      onValueChange={handleChange}
      disabled={isLoading || isSaving}
      testID="settings-keep-running-on-close-row"
    />
  );
}
