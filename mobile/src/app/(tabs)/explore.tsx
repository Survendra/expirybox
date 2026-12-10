
import { useEffect, useState } from "react";
import {
  StyleSheet,
  DeviceEventEmitter,
} from "react-native";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";

import {
  exportBackup,
  restoreBackup,
} from "@/storage/backup";

import {
  authenticateBiometric,
  getBiometricStatus,
} from "@/storage/biometric";
import {
  cancelScheduledReminderNotifications,
  requestNotificationPermission,
  rescheduleEnabledReminderNotifications,
} from "@/storage/notifications";
import { clearReminderNotificationIds } from "@/storage/reminders";
import { VALID_ALERT_OFFSETS } from "@/storage/preferences";
import { useAppPreferences } from "@/components/app-preferences-provider";
import {
  AppAlert as Alert,
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";

const BIOMETRIC_LOCK_KEY = "expirybox_biometric_enabled";

export default function SettingsScreen() {
  const { preferences, updatePreferences } = useAppPreferences();
  const [backupOperation, setBackupOperation] = useState<
    "export" | "restore" | null
  >(null);
  const working = backupOperation !== null;
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(true);
  const [biometricLoadError, setBiometricLoadError] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadBiometricSetting() {
      try {
        const value = await SecureStore.getItemAsync(
          BIOMETRIC_LOCK_KEY
        );

        if (active) setBiometricEnabled(value === "true");
      } catch (error) {
        if (!active) return;
        console.error("Unable to load biometric setting:", error);
        setBiometricEnabled(true);
        setBiometricLoadError(true);
      } finally {
        if (active) setBiometricLoading(false);
      }
    }

    loadBiometricSetting();

    return () => {
      active = false;
    };
  }, []);

  const handleNotificationToggle = async () => {
    if (preferenceBusy || working) return;

    setPreferenceBusy(true);

    try {
      if (preferences.notificationsEnabled) {
        await cancelScheduledReminderNotifications();
        await clearReminderNotificationIds();
        await updatePreferences({ notificationsEnabled: false });
        Alert.alert(
          "Notifications disabled",
          "Scheduled reminder alerts have been canceled. Your reminders are unchanged."
        );
        return;
      }

      const permissionGranted = await requestNotificationPermission();

      if (!permissionGranted) {
        Alert.alert(
          "Permission required",
          "Allow notifications in your device settings to turn reminder notifications on."
        );
        return;
      }

      await updatePreferences({ notificationsEnabled: true });

      try {
        const result = await rescheduleEnabledReminderNotifications();
        Alert.alert(
          "Notifications enabled",
          result.unavailable > 0
            ? `${result.scheduled} alert(s) were scheduled; ${result.unavailable} could not be scheduled. Check notification permission and device limits.`
            : "Future enabled reminder alerts have been scheduled."
        );
      } catch (error) {
        await updatePreferences({ notificationsEnabled: false });
        throw error;
      }
    } catch (error) {
      console.error("Failed to update notification preference:", error);

      Alert.alert(
        "Unable to update notifications",
        error instanceof Error
          ? error.message
          : "Please try again. Your saved reminders have not been deleted."
      );
    } finally {
      setPreferenceBusy(false);
    }
  };

  const toggleDefaultAlert = async (offsetDays: number) => {
    if (preferenceBusy || working) return;

    const defaultAlertOffsets = preferences.defaultAlertOffsets.includes(
      offsetDays
    )
      ? preferences.defaultAlertOffsets.filter((days) => days !== offsetDays)
      : [...preferences.defaultAlertOffsets, offsetDays].sort(
          (left, right) => right - left
        );

    setPreferenceBusy(true);

    try {
      await updatePreferences({ defaultAlertOffsets });
    } catch (error) {
      console.error("Failed to save default alert preferences:", error);
      Alert.alert(
        "Unable to save preferences",
        "Your default alert schedule could not be saved. Please try again."
      );
    } finally {
      setPreferenceBusy(false);
    }
  };

  const handleLanguageChange = async (language: "en" | "hi") => {
    if (language === preferences.language || preferenceBusy || working) return;

    setPreferenceBusy(true);
    let languageUpdated = false;

    try {
      if (preferences.notificationsEnabled) {
        await cancelScheduledReminderNotifications();
        await clearReminderNotificationIds();
      }

      await updatePreferences({ language });
      languageUpdated = true;

      if (preferences.notificationsEnabled) {
        try {
          const result = await rescheduleEnabledReminderNotifications();
          if (result.unavailable > 0) {
            Alert.alert(
              "Language updated",
              `Your language was saved, but ${result.unavailable} reminder notification(s) could not be rescheduled. Check notification permission and device limits.`
            );
          }
        } catch (error) {
          console.error(
            "Language was saved, but notifications could not be rescheduled:",
            error
          );
          Alert.alert(
            "Language updated",
            "Your language was saved, but reminder notifications could not be rescheduled. Check notification permission."
          );
        }
      }
    } catch (error) {
      console.error("Failed to update language preference:", error);
      if (!languageUpdated) {
        Alert.alert(
          "Unable to save preference",
          "Your language setting could not be saved."
        );
      }
    } finally {
      setPreferenceBusy(false);
    }
  };

  const handleBiometricToggle = async () => {
    if (biometricLoading || biometricLoadError || working) return;

    try {
      setBiometricLoading(true);

      if (!biometricEnabled) {
        const status = await getBiometricStatus();

        if (!status.ready) {
          Alert.alert(
            "Biometrics Unavailable",
            "Set up fingerprint or face authentication in your device settings first."
          );
          return;
        }

        const authenticated = await authenticateBiometric();

        if (!authenticated) {
          Alert.alert(
            "Authentication Failed",
            "Biometric authentication is required to enable app lock."
          );
          return;
        }

        await SecureStore.setItemAsync(
          BIOMETRIC_LOCK_KEY,
          "true"
        );

        setBiometricEnabled(true);
        DeviceEventEmitter.emit("biometric-setting-changed", true);

        Alert.alert(
          "App Lock Enabled",
          "Biometric authentication is now enabled."
        );
      } else {
        const authenticated = await authenticateBiometric();

        if (!authenticated) {
          Alert.alert(
            "Authentication Failed",
            "Biometric authentication is required to disable app lock."
          );
          return;
        }

        await SecureStore.deleteItemAsync(BIOMETRIC_LOCK_KEY);

        setBiometricEnabled(false);
        DeviceEventEmitter.emit("biometric-setting-changed", false);

        Alert.alert(
          "App Lock Disabled",
          "Biometric authentication has been disabled."
        );
      }
    } catch (error) {
      console.error("Biometric setting update failed:", error);

      Alert.alert(
        "Unable to Update Setting",
        "Something went wrong. Please try again."
      );
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleExport = async () => {
    if (working) return;

    try {
      setBackupOperation("export");
      const result = await exportBackup();

      Alert.alert(
        result.savedDirectly ? "Backup Downloaded" : "Backup Ready",
        result.savedDirectly
          ? `${result.filename} was downloaded.`
          : `${result.filename} was created. If you dismissed the share sheet without choosing a destination, no copy was saved.`
      );
    } catch (error) {
      console.error("Backup export failed:", error);

      Alert.alert(
        "Export Failed",
        error instanceof Error
          ? error.message
          : "Unable to create your backup. Please try again."
      );
    } finally {
      setBackupOperation(null);
    }
  };

  const handleRestore = async () => {
    if (working) return;

    Alert.alert(
      "Restore Backup",
      "New reminders from the backup will be added. Existing reminders will not be overwritten.",
      [
        {
          text: "Cancel",
          style: "cancel",
          onPress: () =>
            Alert.alert(
              "Restore Cancelled",
              "No reminders were changed."
            ),
        },
        {
          text: "Continue",
          onPress: async () => {
            try {
              setBackupOperation("restore");

              const result = await restoreBackup();

              if (result.cancelled) {
                Alert.alert(
                  "Restore Cancelled",
                  "No reminders were changed."
                );
                return;
              }

              const summary = [
                `Imported: ${result.imported} reminder${result.imported === 1 ? "" : "s"}`,
                `Skipped: ${result.skipped} reminder${result.skipped === 1 ? "" : "s"} (already present)`,
              ];

              if (result.notificationsScheduled > 0) {
                summary.push(
                  `Notifications restored: ${result.notificationsScheduled}`
                );
              }

              if (result.notificationsUnavailable > 0) {
                summary.push(
                  `${result.notificationsUnavailable} notification(s) couldn't be scheduled. Check notification permission.`
                );
              }

              if (result.notificationsSkippedPast > 0) {
                summary.push(
                  `${result.notificationsSkippedPast} past reminder date(s) were not scheduled.`
                );
              }

              if (result.notificationCleanupFailed > 0) {
                summary.push(
                  `Warning: ${result.notificationCleanupFailed} unused notification(s) couldn't be canceled.`
                );
              }

              Alert.alert(
                "Restore Complete",
                summary.join("\n")
              );
            } catch (error) {
              console.error("Backup restore failed:", error);

              Alert.alert(
                "Restore Failed",
                error instanceof Error
                  ? error.message
                  : "Unable to restore your backup. No reminders were imported."
              );
            } finally {
              setBackupOperation(null);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.heading}>Settings</Text>
      </View>
      <Text style={styles.subtitle}>
        Manage your ExpiryBox security, data and backups.
      </Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>App Preferences</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Appearance</Text>
          <Text style={styles.cardDescription}>
            Choose a theme or follow your device setting.
          </Text>
          <View style={styles.optionRow}>
            {(["system", "light", "dark"] as const).map((appearance) => {
              const selected = preferences.appearance === appearance;

              return (
                <Pressable
                  key={appearance}
                  style={[
                    styles.optionChip,
                    selected && styles.optionChipSelected,
                  ]}
                  onPress={() => {
                    void updatePreferences({ appearance }).catch((error) => {
                      console.error(
                        "Failed to save appearance preference:",
                        error
                      );
                      Alert.alert(
                        "Unable to save preference",
                        "Your appearance setting could not be saved."
                      );
                    });
                  }}
                  disabled={preferenceBusy || working}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      selected && styles.optionChipTextSelected,
                    ]}
                  >
                    {appearance === "system"
                      ? "System"
                      : appearance === "light"
                        ? "Light"
                        : "Dark"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Reminder Notifications</Text>
          <Text style={styles.cardDescription}>
            Turn off to cancel scheduled reminder alerts. Your reminders stay saved.
          </Text>
          <View style={styles.toggleRow}>
            <View style={styles.toggleTextContainer}>
              <Text style={styles.toggleTitle}>
                {preferences.notificationsEnabled ? "Enabled" : "Disabled"}
              </Text>
              <Text style={styles.toggleDescription}>
                {preferenceBusy
                  ? "Updating notifications..."
                  : "Schedule alerts for enabled reminders."}
              </Text>
            </View>
            <Pressable
              style={[
                styles.toggle,
                preferences.notificationsEnabled && styles.toggleActive,
                (preferenceBusy || working) && styles.disabledButton,
              ]}
              onPress={() => void handleNotificationToggle()}
              disabled={preferenceBusy || working}
              accessibilityRole="switch"
              accessibilityState={{
                checked: preferences.notificationsEnabled,
                disabled: preferenceBusy || working,
              }}
              accessibilityLabel="Reminder notifications"
            >
              <View
                style={[
                  styles.toggleThumb,
                  preferences.notificationsEnabled &&
                    styles.toggleThumbActive,
                ]}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Default Alert Schedule</Text>
          <Text style={styles.cardDescription}>
            Choose which alerts are preselected for new reminders.
          </Text>
          <View style={styles.optionRow}>
            {VALID_ALERT_OFFSETS.map((days) => {
              const selected =
                preferences.defaultAlertOffsets.includes(days);

              return (
                <Pressable
                  key={days}
                  style={[
                    styles.optionChip,
                    selected && styles.optionChipSelected,
                  ]}
                  onPress={() => void toggleDefaultAlert(days)}
                  disabled={preferenceBusy || working}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      selected && styles.optionChipTextSelected,
                    ]}
                  >
                    {days} days
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Language</Text>
          <Text style={styles.cardDescription}>
            Choose the language used in ExpiryBox.
          </Text>
          <View style={styles.optionRow}>
            {(["en", "hi"] as const).map((language) => {
              const selected = preferences.language === language;

              return (
                <Pressable
                  key={language}
                  style={[
                    styles.optionChip,
                    selected && styles.optionChipSelected,
                  ]}
                  onPress={() => void handleLanguageChange(language)}
                  disabled={preferenceBusy}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      selected && styles.optionChipTextSelected,
                    ]}
                  >
                    {language === "en" ? "English" : "हिन्दी"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Security & Privacy</Text>

        <View style={styles.card}>
          <Text style={styles.cardIcon}>🔐</Text>
          <Text style={styles.cardTitle}>Biometric App Lock</Text>
          <Text style={styles.cardDescription}>
            Protect your reminders using fingerprint or face authentication.
          </Text>

          <View style={styles.toggleRow}>
            <View style={styles.toggleTextContainer}>
              <Text style={styles.toggleTitle}>
                {biometricLoadError
                  ? "Unable to verify"
                  : biometricEnabled
                    ? "Enabled"
                    : "Disabled"}
              </Text>
              <Text style={styles.toggleDescription}>
                {biometricLoadError
                  ? "App lock is being treated as enabled because its saved status could not be read. Restart the app to retry."
                  : biometricEnabled
                    ? "Biometric protection is turned on."
                    : "Require biometrics to protect your app."}
              </Text>
            </View>

            <Pressable
              style={[
                styles.toggle,
                biometricEnabled && styles.toggleActive,
                (biometricLoading || biometricLoadError || working) &&
                  styles.disabledButton,
              ]}
              onPress={handleBiometricToggle}
              disabled={biometricLoading || biometricLoadError || working}
              accessibilityRole="switch"
              accessibilityState={{ checked: biometricEnabled }}
              accessibilityLabel="Biometric app lock"
            >
              <View
                style={[
                  styles.toggleThumb,
                  biometricEnabled && styles.toggleThumbActive,
                ]}
              />
            </Pressable>
          </View>

          {biometricLoading && (
            <Text style={styles.loadingText}>Checking security setting...</Text>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Data & Backup</Text>

        <View style={styles.card}>
          <Text style={styles.cardIcon}>📤</Text>
          <Text style={styles.cardTitle}>Export Backup</Text>
          <Text style={styles.cardDescription}>
            Create a JSON backup of all your reminders and save
            or share it safely.
          </Text>

          <Pressable
            style={[
              styles.primaryButton,
              working && styles.disabledButton,
            ]}
            onPress={handleExport}
            disabled={working}
          >
            <Text style={styles.primaryButtonText}>
              {backupOperation === "export" ? "Exporting..." : "Export Backup"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardIcon}>📥</Text>
          <Text style={styles.cardTitle}>Restore Backup</Text>
          <Text style={styles.cardDescription}>
            Import reminders from an existing ExpiryBox JSON
            backup. Existing reminders will be preserved.
          </Text>

          <Pressable
            style={[
              styles.secondaryButton,
              working && styles.disabledButton,
            ]}
            onPress={handleRestore}
            disabled={working}
          >
            <Text style={styles.secondaryButtonText}>
              {backupOperation === "restore"
                ? "Restoring..."
                : "Restore Backup"}
            </Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.footer}>
        ExpiryBox · Your reminders, always organized.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F7F8F5",
  },
  content: {
    padding: 22,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#F4F5F8",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    fontSize: 40,
    color: "#171717",
    lineHeight: 30,
    fontWeight: "500",
    paddingRight: 14,
    paddingBottom: 9,
  },
  heading: {
    flex: 1,
    textAlign: "left",
    fontSize: 26,
    fontWeight: "800",
    color: "#171717",
  },
  subtitle: {
    fontSize: 14,
    color: "#777777",
    marginTop: 6,
    marginBottom: 30,
  },
  section: {
    gap: 16,
    marginBottom: 26,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#222222",
    marginBottom: 2,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: "#EEEEEE",
  },
  cardIcon: {
    fontSize: 28,
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#171717",
  },
  cardDescription: {
    fontSize: 14,
    lineHeight: 21,
    color: "#777777",
    marginTop: 8,
    marginBottom: 18,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  toggleTextContainer: {
    flex: 1,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#171717",
  },
  toggleDescription: {
    fontSize: 12,
    color: "#777777",
    marginTop: 4,
  },
  toggle: {
    width: 54,
    height: 32,
    borderRadius: 20,
    backgroundColor: "#D1D5DB",
    padding: 3,
    justifyContent: "center",
  },
  toggleActive: {
    backgroundColor: "#16834A",
  },
  toggleThumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
  },
  toggleThumbActive: {
    alignSelf: "flex-end",
  },
  optionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  optionChip: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E2E5E9",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  optionChipSelected: {
    borderColor: "#171717",
    backgroundColor: "#171717",
  },
  optionChipText: {
    color: "#333333",
    fontSize: 13,
    fontWeight: "600",
  },
  optionChipTextSelected: {
    color: "#FFFFFF",
  },
  loadingText: {
    color: "#777777",
    fontSize: 12,
    marginTop: 12,
  },
  primaryButton: {
    backgroundColor: "#171717",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryButton: {
    backgroundColor: "#E8F7EF",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: "#16834A",
    fontSize: 15,
    fontWeight: "700",
  },
  disabledButton: {
    opacity: 0.5,
  },
  footer: {
    textAlign: "center",
    color: "#999999",
    fontSize: 12,
    marginTop: 10,
  },
});
