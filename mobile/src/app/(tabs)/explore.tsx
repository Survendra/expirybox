
import { useEffect, useState } from "react";
import {
  StyleSheet,
  DeviceEventEmitter,
} from "react-native";
import { router, type Href } from "expo-router";
import * as SecureStore from "expo-secure-store";

import {
  exportBackup,
  restoreBackup,
} from "@/storage/backup";

import {
  BIOMETRIC_LOCK_KEY,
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
import { useAuth } from "@/components/auth-provider";
import {
  AppAlert as Alert,
  AppLoadingText,
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppScreenHeader,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";

export default function SettingsScreen() {
  const { preferences, updatePreferences } = useAppPreferences();
  const {
    configured: cloudConfigured,
    user,
    syncing,
    lastSyncedAt,
    syncNow,
    signOut,
    deleteAccount,
    hasPendingLocalChanges,
  } = useAuth();
  const [accountBusy, setAccountBusy] = useState(false);
  const [backupOperation, setBackupOperation] = useState<
    "export" | "restore" | null
  >(null);
  const working = backupOperation !== null;
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [notificationBusy, setNotificationBusy] = useState(false);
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
      } catch {
        if (!active) return;
        console.error("Unable to load biometric setting.");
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
    if (preferenceBusy || notificationBusy || working) return;

    setPreferenceBusy(true);
    setNotificationBusy(true);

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
      console.error("Failed to update notification preference.");

      Alert.alert(
        "Unable to update notifications",
        error instanceof Error
          ? error.message
          : "Please try again. Your saved reminders have not been deleted."
      );
    } finally {
      setPreferenceBusy(false);
      setNotificationBusy(false);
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
    } catch {
      console.error("Failed to save default alert preferences.");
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
        } catch {
          console.error(
            "Language was saved, but notifications could not be rescheduled."
          );
          Alert.alert(
            "Language updated",
            "Your language was saved, but reminder notifications could not be rescheduled. Check notification permission."
          );
        }
      }
    } catch {
      console.error("Failed to update language preference.");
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
          "true",
          {
            keychainAccessible: SecureStore.WHEN_UNLOCKED,
          }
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
    } catch {
      console.error("Biometric setting update failed.");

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
      console.error("Backup export failed.");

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

  const handleSyncNow = async () => {
    if (accountBusy || syncing || working) return;

    setAccountBusy(true);
    try {
      const result = await syncNow({ rescheduleNotifications: true });
      if (result) {
        Alert.alert(
          "Sync complete",
          `Uploaded: ${result.pushed}, Downloaded: ${result.pulled}.`
        );
      }
    } catch (error) {
      Alert.alert(
        "Sync failed",
        error instanceof Error
          ? error.message
          : "Unable to sync your reminders. Please try again."
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const performSignOut = async () => {
    setAccountBusy(true);
    try {
      await signOut();
      Alert.alert(
        "Signed out",
        "Local reminders and scheduled notifications on this device have been cleared. Sign back in anytime to restore them."
      );
    } catch (error) {
      Alert.alert(
        "Sign out failed",
        error instanceof Error
          ? error.message
          : "Unable to sign out right now. Please try again."
      );
    } finally {
      setAccountBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (accountBusy || syncing || working) return;

    const unsynced = await hasPendingLocalChanges();
    Alert.alert(
      "Log Out",
      unsynced
        ? "You have unsynced local changes. Sync first or log out and discard unsynced changes from this device?"
        : "Your synced reminders remain safely stored in your account. Local copies and alerts on this device will be cleared.",
      [
        { text: "Cancel", style: "cancel" },
        ...(unsynced
          ? [
              {
                text: "Sync First",
                onPress: () => void handleSyncNow(),
              },
            ]
          : []),
        {
          text: "Log Out",
          style: "destructive" as const,
          onPress: () => void performSignOut(),
        },
      ]
    );
  };

  const handleDeleteAccount = () => {
    if (accountBusy || syncing || working) return;

    Alert.alert(
      "Delete Account",
      "This permanently deletes your account and all cloud reminders. This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: () => {
            Alert.alert(
              "Confirm Deletion",
              "Are you sure you want to permanently delete your ExpiryBox account and data?",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete Permanently",
                  style: "destructive",
                  onPress: async () => {
                    setAccountBusy(true);
                    try {
                      await deleteAccount();
                      Alert.alert(
                        "Account deleted",
                        "Your account and reminders have been permanently deleted."
                      );
                    } catch (error) {
                      Alert.alert(
                        "Delete failed",
                        error instanceof Error
                          ? error.message
                          : "Unable to delete your account right now."
                      );
                    } finally {
                      setAccountBusy(false);
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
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
              console.error("Backup restore failed.");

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
      <AppScreenHeader title="Settings" onBack={() => router.back()} />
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
                    void updatePreferences({ appearance }).catch(() => {
                      console.error("Failed to save appearance preference.");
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
                {notificationBusy
                  ? "Updating notifications..."
                  : "Schedule alerts for enabled reminders."}
              </Text>
            </View>
            <Pressable
              style={[
                styles.toggle,
                preferences.notificationsEnabled && styles.toggleActive,
                (notificationBusy || working) && styles.disabledButton,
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
                    {days} {days === 1 ? "day" : "days"}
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
          <Text style={styles.cardIcon} accessible={false}>🔐</Text>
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
            <AppLoadingText style={styles.loadingText}>
              Checking security setting...
            </AppLoadingText>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account & Cloud Sync</Text>

        {user ? (
          <View style={styles.card}>
            <Text style={styles.cardIcon} accessible={false}>☁️</Text>
            <Text style={styles.cardTitle}>Signed In</Text>
            <Text style={styles.cardDescription} translate={false}>
              {user.email ?? "ExpiryBox Account"}
            </Text>
            <Text style={styles.syncMetaText}>
              {syncing
                ? "Syncing reminders..."
                : lastSyncedAt
                  ? `Last synced: ${new Date(lastSyncedAt).toLocaleString()}`
                  : "Not synced yet"}
            </Text>

            <View style={styles.accountButtonGroup}>
              <Pressable
                style={[
                  styles.primaryButton,
                  (accountBusy || syncing || working) && styles.disabledButton,
                ]}
                onPress={() => void handleSyncNow()}
                disabled={accountBusy || syncing || working}
              >
                <Text style={styles.primaryButtonText}>
                  {syncing ? "Syncing..." : "Sync Now"}
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.outlineButton,
                  (accountBusy || syncing || working) && styles.disabledButton,
                ]}
                onPress={() => void handleSignOut()}
                disabled={accountBusy || syncing || working}
              >
                <Text style={styles.outlineButtonText}>Log Out</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.dangerButton,
                  (accountBusy || syncing || working) && styles.disabledButton,
                ]}
                onPress={handleDeleteAccount}
                disabled={accountBusy || syncing || working}
              >
                <Text style={styles.dangerButtonText}>Delete Account</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.cardIcon} accessible={false}>☁️</Text>
            <Text style={styles.cardTitle}>Cloud Backup & Account</Text>
            <Text style={styles.cardDescription}>
              {cloudConfigured
                ? "Sign in to automatically keep your reminders saved even if you reinstall the app."
                : "Cloud sync is not configured yet. Add your Supabase keys to mobile/.env to enable login and cloud backup."}
            </Text>

            <View style={styles.accountButtonGroup}>
              <Pressable
                style={[styles.primaryButton, working && styles.disabledButton]}
                onPress={() => router.push("/login" as Href)}
                disabled={working}
              >
                <Text style={styles.primaryButtonText}>Sign In</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.secondaryButton,
                  working && styles.disabledButton,
                ]}
                onPress={() => router.push("/signup" as Href)}
                disabled={working}
              >
                <Text style={styles.secondaryButtonText}>Create Account</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Data & Backup</Text>

        <View style={styles.card}>
          <Text style={styles.cardIcon} accessible={false}>📤</Text>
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
            accessibilityState={{
              busy: backupOperation === "export",
              disabled: working,
            }}
          >
            <Text style={styles.primaryButtonText}>
              {backupOperation === "export" ? "Exporting..." : "Export Backup"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardIcon} accessible={false}>📥</Text>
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
            accessibilityState={{
              busy: backupOperation === "restore",
              disabled: working,
            }}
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
    padding: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  subtitle: {
    fontSize: 14,
    color: "#777777",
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
  syncMetaText: {
    fontSize: 12,
    color: "#777777",
    marginBottom: 16,
  },
  accountButtonGroup: {
    gap: 10,
  },
  outlineButton: {
    borderWidth: 1,
    borderColor: "#171717",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  outlineButtonText: {
    color: "#171717",
    fontSize: 15,
    fontWeight: "700",
  },
  dangerButton: {
    backgroundColor: "#FFECEC",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  dangerButtonText: {
    color: "#D32F2F",
    fontSize: 15,
    fontWeight: "700",
  },
  footer: {
    textAlign: "center",
    color: "#999999",
    fontSize: 12,
    marginTop: 10,
  },
});
