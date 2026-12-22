import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  useColorScheme,
} from "react-native";
import * as Crypto from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { saveReminder, type ReminderAlert } from "@/storage/reminders";
import {
  cancelReminderNotifications,
  requestExactAlarmPermission,
  requestNotificationPermission,
  scheduleReminderAlertNotification,
} from "@/storage/notifications";
import { isAfterCalendarDay, parseStoredAlertDate } from "@/storage/backup-domain";
import { useAppPreferences } from "@/components/app-preferences-provider";
import {
  AppAlert as Alert,
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppSafeAreaView as SafeAreaView,
  AppScreenHeader,
  AppText as Text,
  AppTextInput as TextInput,
  AppView as View,
} from "@/components/app-primitives";

function getInitialExpiryDate(value?: string): Date | null {
  if (!value) return null;

  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;

  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);

  return date >= today ? date : null;
}

function getPresetAlertValidationError(
  days: number,
  expiryDate: Date | null
): string | null {
  if (!expiryDate) return null;

  const alertDate = new Date(expiryDate);
  alertDate.setDate(alertDate.getDate() - days);
  alertDate.setHours(9, 0, 0, 0);

  return alertDate.getTime() <= Date.now()
    ? `The ${days}-day alert would be in the past. Please deselect it or choose a later expiry date.`
    : null;
}

function getCustomAlertValidationError(
  alertDate: Date,
  expiryDate: Date | null
): string | null {
  if (alertDate.getTime() <= Date.now()) {
    return "Please select a future alert date and time.";
  }

  if (expiryDate && isAfterCalendarDay(alertDate, expiryDate)) {
    return "The alert cannot be after the expiry date.";
  }

  return null;
}

export default function AddReminderScreen() {
  const colorScheme = useColorScheme();
  const { preferences, loading: preferencesLoading } = useAppPreferences();
  const { expiryDate: initialExpiryDate } = useLocalSearchParams<{
    expiryDate?: string;
  }>();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [expiryDate, setExpiryDate] = useState<Date | null>(() =>
    getInitialExpiryDate(initialExpiryDate)
  );
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedPresets, setSelectedPresets] = useState<number[]>(
    () => preferences.defaultAlertOffsets
  );
  const hasLoadedDefaultAlerts = useRef(false);
  const [presetSelectionError, setPresetSelectionError] =
    useState<string | null>(null);

  const [customAlerts, setCustomAlerts] = useState<
    { id: string; date: Date; enabled: boolean }[]
  >([]);

  const [customAlertDate, setCustomAlertDate] = useState<Date>(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    date.setHours(9, 0, 0, 0);
    return date;
  });
  const [customAlertDateChanged, setCustomAlertDateChanged] = useState(false);

  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [showCustomTimePicker, setShowCustomTimePicker] = useState(false);

  useEffect(() => {
    if (preferencesLoading || hasLoadedDefaultAlerts.current) return;

    setSelectedPresets(preferences.defaultAlertOffsets);
    hasLoadedDefaultAlerts.current = true;
  }, [preferences.defaultAlertOffsets, preferencesLoading]);

  const invalidSelectedPreset = expiryDate
    ? selectedPresets.find(
        (days) => getPresetAlertValidationError(days, expiryDate) !== null
      )
    : undefined;
  const presetAlertError =
    invalidSelectedPreset !== undefined
      ? getPresetAlertValidationError(invalidSelectedPreset, expiryDate)
      : presetSelectionError;
  const invalidSavedCustomAlert = customAlerts.find(
    (alert) =>
      alert.enabled &&
      getCustomAlertValidationError(alert.date, expiryDate) !== null
  );
  const customAlertError = invalidSavedCustomAlert
    ? getCustomAlertValidationError(
        invalidSavedCustomAlert.date,
        expiryDate
      )
    : customAlertDateChanged
      ? getCustomAlertValidationError(customAlertDate, expiryDate)
      : null;

  const togglePreset = (days: number) => {
    if (selectedPresets.includes(days)) {
      setSelectedPresets((previous) =>
        previous.filter((item) => item !== days)
      );
      setPresetSelectionError(null);
      return;
    }

    const error = getPresetAlertValidationError(days, expiryDate);
    if (error) {
      setPresetSelectionError(error);
      return;
    }

    setSelectedPresets((previous) => [...previous, days]);
    setPresetSelectionError(null);
  };

  const toggleCustomAlert = (id: string) => {
    setCustomAlerts((previous) =>
      previous.map((alert) =>
        alert.id === id
          ? { ...alert, enabled: !alert.enabled }
          : alert
      )
    );
  };

  const removeCustomAlert = (id: string) => {
    setCustomAlerts((previous) =>
      previous.filter((alert) => alert.id !== id)
    );
  };

  const addCustomAlert = () => {
    if (!expiryDate) {
      Alert.alert("Missing expiry date", "Please select an expiry date first.");
      return;
    }

    const validationError = getCustomAlertValidationError(
      customAlertDate,
      expiryDate
    );
    if (validationError) {
      setCustomAlertDateChanged(true);
      Alert.alert("Invalid alert", validationError);
      return;
    }

    setCustomAlerts((previous) => [
      ...previous,
      {
        id: `custom-${Crypto.randomUUID()}`,
        date: new Date(customAlertDate),
        enabled: true,
      },
    ]);
    setCustomAlertDateChanged(false);

    const nextDate = new Date(customAlertDate);
    nextDate.setDate(nextDate.getDate() + 1);
    if (!isAfterCalendarDay(nextDate, expiryDate)) {
      setCustomAlertDate(nextDate);
    }
  };

    const formatDate = (date: Date | null) => {
    if (!date) return "";

    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
  };

  const formatDateTime = (date: Date | null) => {
  if (!date) return "";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${day}/${month}/${year} ${hours}:${minutes}`;
};

  const categories = [
    { name: "Insurance", icon: "🛡️" },
    { name: "Documents", icon: "📄" },
    { name: "Cards", icon: "💳" },
    { name: "Vehicle", icon: "🚗" },
    { name: "Warranty", icon: "💻" },
    { name: "Subscription", icon: "📺" },
    { name: "Rent", icon: "🏠" },
    { name: "Certificate", icon: "🎓" },
    { name: "Membership", icon: "⭐" },
    { name: "Domain", icon: "🌐" },
    { name: "Other", icon: "📦" },
    ];

  const handleSave = async () => {
    if (saving) return;

    if (!name.trim()) {
      Alert.alert(
        "Missing item name",
        "Please enter what you want to remember."
      );
      return;
    }

    if (!category) {
      Alert.alert("Missing category", "Please select a category.");
      return;
    }

    if (!expiryDate) {
      Alert.alert("Missing expiry date", "Please select an expiry date.");
      return;
    }

    const customAlertsToSave = customAlertDateChanged
      ? [
          ...customAlerts,
          {
            id: `custom-${Crypto.randomUUID()}`,
            date: new Date(customAlertDate),
            enabled: true,
          },
        ]
      : customAlerts;

    const invalidCustomAlert = customAlertsToSave.find(
      (alert) =>
        alert.enabled &&
        getCustomAlertValidationError(alert.date, expiryDate) !== null
    );
    if (invalidCustomAlert) {
      const errorMessage =
        getCustomAlertValidationError(invalidCustomAlert.date, expiryDate) ??
        "Please fix your custom alert before saving.";
      Alert.alert("Invalid alert", errorMessage);
      return;
    }

    const pastPreset = selectedPresets.find(
      (days) => getPresetAlertValidationError(days, expiryDate) !== null
    );

    if (pastPreset !== undefined) {
      const errorMessage = getPresetAlertValidationError(pastPreset, expiryDate);
      setPresetSelectionError(errorMessage);
      if (errorMessage) {
        Alert.alert("Invalid alert", errorMessage);
      }
      return;
    }

    setSaving(true);

    const reminderId = Crypto.randomUUID();
    const scheduledNotificationIds: string[] = [];
    let notificationsUnavailable = 0;

    try {
      const alertsToSave: ReminderAlert[] = [];

      // Generate preset alert dates relative to the expiry date.
      selectedPresets.forEach((days) => {
        const date = new Date(expiryDate);
        date.setDate(date.getDate() - days);
        date.setHours(9, 0, 0, 0);

        alertsToSave.push({
          id: `${reminderId}-preset-${days}`,
          reminderId,
          type: "preset",
          offsetDays: days,
          scheduledDate: date.toISOString(),
          enabled: true,
        });
      });

      // Add custom alerts with their selected absolute dates.
      customAlertsToSave.forEach((alert) => {
        alertsToSave.push({
          id: alert.id,
          reminderId,
          type: "custom",
          scheduledDate: alert.date.toISOString(),
          enabled: alert.enabled,
        });
      });

      // Schedule each enabled alert independently.
      const finalAlerts: ReminderAlert[] = [];
      let alertsCanBeScheduled = preferences.notificationsEnabled;

      if (
        alertsCanBeScheduled &&
        alertsToSave.some((alert) => alert.enabled)
      ) {
        try {
          alertsCanBeScheduled = await requestNotificationPermission();
          if (alertsCanBeScheduled && Platform.OS === "android") {
            // Request exact alarm access when available; scheduling falls back to inexact alerts if denied.
            await requestExactAlarmPermission().catch(() => false);
          }
        } catch {
          console.error("Unable to request reminder notification permissions.");
          alertsCanBeScheduled = false;
        }
      }

      for (const alert of alertsToSave) {
        let notificationId: string | undefined;
        const alertDate = parseStoredAlertDate(alert.scheduledDate);

        if (alert.enabled && alertsCanBeScheduled && alertDate) {
          try {
            notificationId = await scheduleReminderAlertNotification(
              name.trim(),
              alertDate,
              reminderId,
              alert.type
            ) ?? undefined;
          } catch {
            console.error("Failed to schedule a reminder alert.");
          }
        }

        if (alert.enabled) {
          if (notificationId) {
            scheduledNotificationIds.push(notificationId);
          } else {
            notificationsUnavailable += 1;
          }
        }

        finalAlerts.push({
          ...alert,
          notificationId,
        });
      }

      const firstAlert = finalAlerts.find(
        (alert) => alert.enabled
      );
      const firstAlertDate = firstAlert
        ? parseStoredAlertDate(firstAlert.scheduledDate)
        : undefined;

      await saveReminder({
        id: reminderId,
        name: name.trim(),
        category,
        expiryDate: formatDate(expiryDate),
        reminderDate: firstAlertDate
          ? formatDateTime(firstAlertDate)
          : undefined,
        notificationId: firstAlert?.notificationId,
        alerts: finalAlerts,
      });

      Alert.alert(
        "Reminder Added",
        `${name} has been added successfully.${
          notificationsUnavailable > 0
            ? ` ${notificationsUnavailable} alert(s) could not be scheduled. Check notification permission and settings.`
            : ""
        }`,
        [
          {
            text: "OK",
            onPress: () => router.replace("/"),
          },
        ]
      );
    } catch {
      const failedCancellations =
        await cancelReminderNotifications(scheduledNotificationIds);

      console.error("Failed to save reminder.");

      Alert.alert(
        "Error",
        `Unable to save the reminder. Please try again.${
          failedCancellations.length > 0
            ? " Some scheduled notifications could not be canceled."
            : ""
        }`
      );

      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardAvoiding}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <AppScreenHeader
          title="Add Reminder"
          onBack={() => router.replace("/")}
        />

        <Text style={styles.subtitle}>
          Keep track of important expiry dates.
        </Text>

        <View style={styles.form}>
        <Text style={styles.label}>
          What do you want to remember?
        </Text>

        <TextInput
          style={styles.input}
          placeholder="e.g. Car Insurance"
          accessibilityLabel="Reminder name"
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.label}>Category</Text>

        <View style={styles.categoryContainer}>
            {categories.map((item) => {
                const selected = category === item.name;

                return (
                <Pressable
                    key={item.name}
                    style={[
                    styles.categoryChip,
                    selected && styles.categoryChipSelected,
                    ]}
                    onPress={() => setCategory(item.name)}
                    accessibilityLabel={item.name}
                    accessibilityState={{ selected }}
                >
                    <Text style={styles.categoryIcon} accessible={false}>
                      {item.icon}
                    </Text>

                    <Text
                        style={[
                            styles.categoryText,
                            selected && styles.categoryTextSelected,
                        ]}
                    >
                        {item.name}
                        {selected ? " ✓" : ""}
                    </Text>
                </Pressable>
                );
            })}
        </View>

        <Text style={styles.label}>Expiry Date</Text>

        <Pressable
          style={styles.dateInput}
          onPress={() => setShowExpiryPicker(true)}
          accessibilityLabel={
            expiryDate
              ? `Expiry date, ${formatDate(expiryDate)}`
              : "Select expiry date"
          }
        >
          <Text
            style={
              expiryDate
                ? styles.dateText
                : styles.placeholderText
            }
          >
            {expiryDate
              ? formatDate(expiryDate)
              : "Select expiry date"}
          </Text>

          <Text style={styles.calendarIcon} accessible={false}>📅</Text>
        </Pressable>

        {showExpiryPicker && (
          <View>
            <DateTimePicker
              value={expiryDate || new Date()}
              mode="date"
              themeVariant={colorScheme === "dark" ? "dark" : "light"}
              display={Platform.OS === "ios" ? "spinner" : "default"}
              minimumDate={new Date()}
              onChange={(event, selectedDate) => {
                if (Platform.OS !== "ios") {
                  setShowExpiryPicker(false);
                }

                if (selectedDate && event.type !== "dismissed") {
                  setExpiryDate(selectedDate);
                  setPresetSelectionError(null);

                  if (
                    !customAlertDateChanged &&
                    isAfterCalendarDay(customAlertDate, selectedDate)
                  ) {
                    const adjusted = new Date(selectedDate);
                    adjusted.setHours(9, 0, 0, 0);
                    if (adjusted.getTime() <= Date.now()) {
                      const soon = new Date();
                      soon.setSeconds(0, 0);
                      soon.setMinutes(soon.getMinutes() + 1);
                      setCustomAlertDate(soon);
                    } else {
                      setCustomAlertDate(adjusted);
                    }
                  }
                }
              }}
            />
            {Platform.OS === "ios" && (
              <Pressable
                style={styles.pickerDoneButton}
                onPress={() => setShowExpiryPicker(false)}
              >
                <Text style={styles.pickerDoneText}>Done</Text>
              </Pressable>
            )}
          </View>
        )}

        <Text style={styles.label}>Reminder Alerts</Text>

        <Text style={styles.alertDescription}>
          Choose when you want to receive alerts before expiry.
        </Text>

        <View style={styles.presetContainer}>
          {[30, 14, 7, 1].map((days) => {
            const selected = selectedPresets.includes(days);

            return (
              <Pressable
                key={days}
                style={[
                  styles.presetChip,
                  selected && styles.presetChipSelected,
                ]}
                onPress={() => togglePreset(days)}
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.presetText,
                    selected && styles.presetTextSelected,
                  ]}
                >
                  {days} {days === 1 ? "day" : "days"} before {selected ? "✓" : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {presetAlertError && (
          <View
            accessibilityRole="alert"
            style={styles.validationBanner}
          >
            <View style={styles.validationIcon}>
              <Text style={styles.validationIconText}>!</Text>
            </View>
            <View style={styles.validationContent}>
              <Text style={styles.validationTitle}>
                Alert needs attention
              </Text>
              <Text style={styles.validationMessage}>
                {presetAlertError}
              </Text>
            </View>
          </View>
        )}

        <Text style={styles.label}>Custom Alerts</Text>

        <Text style={styles.alertDescription}>
          A changed date or time is saved as an alert. Tap Add Custom Alert
          to add another.
        </Text>

        {customAlerts.map((alert) => (
          <View key={alert.id} style={styles.customAlertRow}>
            <Pressable
              style={styles.customAlertToggle}
              onPress={() => toggleCustomAlert(alert.id)}
              accessibilityRole="switch"
              accessibilityLabel={`${alert.enabled ? "Disable" : "Enable"} alert for ${formatDateTime(alert.date)}`}
              accessibilityState={{ checked: alert.enabled }}
            >
              <Text style={styles.customAlertText}>
                {alert.enabled ? "🔔" : "🔕"}{" "}
                {formatDateTime(alert.date)}
                {alert.enabled ? "" : " (Disabled)"}
              </Text>
            </Pressable>

            <Pressable onPress={() => removeCustomAlert(alert.id)}>
              <Text style={styles.removeAlertText}>Remove</Text>
            </Pressable>
          </View>
        ))}

        <Pressable
          style={styles.dateInput}
          onPress={() => setShowCustomDatePicker(true)}
          accessibilityLabel={`Select custom alert date, ${formatDate(customAlertDate)}`}
        >
          <Text style={styles.dateText}>
            {formatDate(customAlertDate)}
          </Text>
          <Text style={styles.calendarIcon} accessible={false}>📅</Text>
        </Pressable>

        <Pressable
          style={[styles.dateInput, { marginTop: 10 }]}
          onPress={() => setShowCustomTimePicker(true)}
          accessibilityLabel={`Select custom alert time, ${customAlertDate.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}`}
        >
          <Text style={styles.dateText}>
            {customAlertDate.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
          <Text style={styles.calendarIcon} accessible={false}>🕐</Text>
        </Pressable>

        {showCustomDatePicker && (
          <View>
            <DateTimePicker
              value={customAlertDate}
              mode="date"
              themeVariant={colorScheme === "dark" ? "dark" : "light"}
              display={Platform.OS === "ios" ? "spinner" : "default"}
              minimumDate={new Date()}
              onChange={(event, selectedDate) => {
                if (Platform.OS !== "ios") {
                  setShowCustomDatePicker(false);
                }

                if (selectedDate && event.type !== "dismissed") {
                  const updated = new Date(customAlertDate);
                  updated.setFullYear(
                    selectedDate.getFullYear(),
                    selectedDate.getMonth(),
                    selectedDate.getDate()
                  );
                  setCustomAlertDate(updated);
                  setCustomAlertDateChanged(true);
                }
              }}
            />
            {Platform.OS === "ios" && (
              <Pressable
                style={styles.pickerDoneButton}
                onPress={() => setShowCustomDatePicker(false)}
              >
                <Text style={styles.pickerDoneText}>Done</Text>
              </Pressable>
            )}
          </View>
        )}

        {showCustomTimePicker && (
          <View>
            <DateTimePicker
              value={customAlertDate}
              mode="time"
              themeVariant={colorScheme === "dark" ? "dark" : "light"}
              display={Platform.OS === "ios" ? "spinner" : "default"}
              onChange={(event, selectedTime) => {
                if (Platform.OS !== "ios") {
                  setShowCustomTimePicker(false);
                }

                if (selectedTime && event.type !== "dismissed") {
                  const updated = new Date(customAlertDate);
                  updated.setHours(
                    selectedTime.getHours(),
                    selectedTime.getMinutes(),
                    0,
                    0
                  );
                  setCustomAlertDate(updated);
                  setCustomAlertDateChanged(true);
                }
              }}
            />
            {Platform.OS === "ios" && (
              <Pressable
                style={styles.pickerDoneButton}
                onPress={() => setShowCustomTimePicker(false)}
              >
                <Text style={styles.pickerDoneText}>Done</Text>
              </Pressable>
            )}
          </View>
        )}

        {customAlertError && (
          <View
            accessibilityRole="alert"
            style={styles.validationBanner}
          >
            <View style={styles.validationIcon}>
              <Text style={styles.validationIconText}>!</Text>
            </View>
            <View style={styles.validationContent}>
              <Text style={styles.validationTitle}>
                Alert needs attention
              </Text>
              <Text style={styles.validationMessage}>
                {customAlertError}
              </Text>
            </View>
          </View>
        )}

        <Pressable
          style={styles.addCustomButton}
          onPress={addCustomAlert}
          accessibilityLabel="Add custom alert"
        >
          <Text style={styles.addCustomButtonText}>
            + Add Custom Alert
          </Text>
        </Pressable>

        <Pressable
            style={[
                styles.saveButton,
                saving && styles.saveButtonDisabled,
            ]}
            onPress={handleSave}
            disabled={saving}
            accessibilityState={{ busy: saving, disabled: saving }}
        >
            <Text style={styles.saveButtonText}>
                {saving ? "Saving..." : "Save Reminder"}
            </Text>
        </Pressable>
        </View>
      </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F7F8FA",
  },
  keyboardAvoiding: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: "#F7F8FA",
    paddingHorizontal: 20,
  },

  subtitle: {
    color: "#777",
    fontSize: 15,
    marginBottom: 24,
  },

  form: {
    paddingBottom: 40,
  },

  label: {
    fontSize: 15,
    fontWeight: "600",
    color: "#222",
    marginBottom: 8,
    marginTop: 18,
  },

  input: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E4E4E4",
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 15,
    fontSize: 15,
  },

  dateInput: {
    backgroundColor: "#FFF",
    borderWidth: 1,
    borderColor: "#E4E4E4",
    borderRadius: 14,
    paddingHorizontal: 15,
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  dateText: {
    color: "#111",
    fontSize: 15,
  },

  placeholderText: {
    color: "#999",
    fontSize: 15,
  },

  calendarIcon: {
    fontSize: 20,
  },

  saveButton: {
    backgroundColor: "#111",
    borderRadius: 15,
    paddingVertical: 17,
    alignItems: "center",
    marginTop: 35,
  },

  saveButtonText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },

  categoryContainer: {
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 10,
  marginBottom: 20,
},

categoryChip: {
  flexDirection: "row",
  alignItems: "center",
  paddingVertical: 10,
  paddingHorizontal: 14,
  borderRadius: 20,
  borderWidth: 1,
  borderColor: "#E2E5E9",
  backgroundColor: "#FFFFFF",
},

categoryChipSelected: {
  backgroundColor: "#111111",
  borderColor: "#111111",
},

categoryIcon: {
  fontSize: 16,
  marginRight: 6,
},

categoryText: {
  fontSize: 14,
  color: "#333333",
  fontWeight: "500",
},

categoryTextSelected: {
  color: "#FFFFFF",
  fontWeight: "600",
},

saveButtonDisabled: {
  opacity: 0.6,
},

alertDescription: {
  color: "#777",
  fontSize: 13,
  marginBottom: 12,
},

validationBanner: {
  flexDirection: "row",
  alignItems: "flex-start",
  backgroundColor: "#FFECEC",
  borderLeftWidth: 4,
  borderLeftColor: "#D32F2F",
  borderRadius: 10,
  padding: 12,
  marginTop: 10,
},

validationIcon: {
  width: 22,
  height: 22,
  borderRadius: 11,
  backgroundColor: "#D32F2F",
  alignItems: "center",
  justifyContent: "center",
},

validationIconText: {
  color: "#FFFFFF",
  fontSize: 14,
  fontWeight: "700",
},

validationContent: {
  flex: 1,
  marginLeft: 10,
},

validationTitle: {
  color: "#B42318",
  fontSize: 13,
  fontWeight: "700",
},

validationMessage: {
  color: "#5F2120",
  fontSize: 13,
  lineHeight: 18,
  marginTop: 3,
},

presetContainer: {
  flexDirection: "row",
  flexWrap: "wrap",
  gap: 10,
},

presetChip: {
  paddingVertical: 11,
  paddingHorizontal: 14,
  borderRadius: 20,
  borderWidth: 1,
  borderColor: "#E2E5E9",
  backgroundColor: "#FFFFFF",
},

presetChipSelected: {
  backgroundColor: "#111111",
  borderColor: "#111111",
},

presetText: {
  color: "#333333",
  fontSize: 13,
  fontWeight: "500",
},

presetTextSelected: {
  color: "#FFFFFF",
},

customAlertRow: {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  backgroundColor: "#FFFFFF",
  borderWidth: 1,
  borderColor: "#E4E4E4",
  borderRadius: 12,
  padding: 13,
  marginBottom: 10,
},

customAlertToggle: {
  flex: 1,
},

customAlertText: {
  fontSize: 14,
  color: "#222222",
},

removeAlertText: {
  color: "#D33A3A",
  fontSize: 13,
  fontWeight: "600",
  marginLeft: 10,
},

addCustomButton: {
  borderWidth: 1,
  borderColor: "#111111",
  borderRadius: 12,
  padding: 14,
  alignItems: "center",
  marginTop: 12,
},

addCustomButtonText: {
  color: "#111111",
  fontSize: 14,
  fontWeight: "600",
},

pickerDoneButton: {
  alignSelf: "flex-end",
  paddingHorizontal: 16,
  paddingVertical: 10,
  marginTop: 6,
  borderRadius: 10,
  backgroundColor: "#111111",
},

pickerDoneText: {
  color: "#FFFFFF",
  fontSize: 14,
  fontWeight: "600",
},
});