import {
  Platform,
  StyleSheet,
} from "react-native";
import * as Crypto from "expo-crypto";
import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { saveReminder, type ReminderAlert } from "@/storage/reminders";
import {
  cancelReminderNotifications,
  requestExactAlarmPermission,
  requestNotificationPermission,
  scheduleReminderAlertNotification,
} from "@/storage/notifications";
import { isAfterCalendarDay } from "@/storage/backup-domain";
import { useAppPreferences } from "@/components/app-preferences-provider";
import {
  AppAlert as Alert,
  AppPressable as Pressable,
  AppScrollView as ScrollView,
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

export default function AddReminderScreen() {
  const { preferences } = useAppPreferences();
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

  const [customAlerts, setCustomAlerts] = useState<
    { id: string; date: Date; enabled: boolean }[]
  >([]);

  const [customAlertDate, setCustomAlertDate] = useState<Date>(() => {
    const date = new Date();
    date.setSeconds(0, 0);
    date.setMinutes(date.getMinutes() + 1);
    return date;
  });

  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [showCustomTimePicker, setShowCustomTimePicker] = useState(false);

  const togglePreset = (days: number) => {
    setSelectedPresets((previous) =>
      previous.includes(days)
        ? previous.filter((item) => item !== days)
        : [...previous, days]
    );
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
    if (!expiryDate) return;

    if (customAlertDate.getTime() <= Date.now()) {
      Alert.alert("Invalid date", "Please select a future alert date and time.");
      return;
    }

    if (isAfterCalendarDay(customAlertDate, expiryDate)) {
      Alert.alert(
        "Invalid date",
        "The alert cannot be after the expiry date."
      );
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

    const nextDate = new Date(customAlertDate);
    nextDate.setDate(nextDate.getDate() + 1);
    setCustomAlertDate(nextDate);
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

    for (const alert of customAlerts) {
      if (alert.enabled && isAfterCalendarDay(alert.date, expiryDate)) {
        Alert.alert(
          "Invalid alert",
          "A custom alert cannot be after the expiry date."
        );
        return;
      }
    }

    const now = new Date();

    // Ensure every selected preset alert is still in the future.
    // Preset notifications are scheduled for 9:00 AM.
    const pastPreset = selectedPresets.find((days) => {
      const date = new Date(expiryDate);
      date.setDate(date.getDate() - days);
      date.setHours(9, 0, 0, 0);

      return date.getTime() <= now.getTime();
    });

    if (pastPreset !== undefined) {
      Alert.alert(
        "Invalid preset alert",
        `The ${pastPreset}-day alert would be in the past. Please deselect it or choose a later expiry date.`
      );
      return;
    }

    // Ensure custom alerts are still in the future.
    if (customAlerts.some((alert) => alert.enabled && alert.date <= now)) {
      Alert.alert(
        "Invalid custom alert",
        "One or more enabled custom alerts are in the past. Please update or remove them."
      );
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
      customAlerts.forEach((alert) => {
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
          if (alertsCanBeScheduled) {
            alertsCanBeScheduled = await requestExactAlarmPermission();
          }
        } catch (error) {
          console.error(
            "Unable to request reminder notification permissions:",
            error
          );
          alertsCanBeScheduled = false;
        }
      }

      for (const alert of alertsToSave) {
        let notificationId: string | undefined;

        if (alert.enabled && alertsCanBeScheduled) {
          try {
            notificationId = await scheduleReminderAlertNotification(
              name.trim(),
              new Date(alert.scheduledDate),
              reminderId,
              alert.type
            ) ?? undefined;
          } catch (error) {
            console.error(
              `Failed to schedule alert "${alert.id}" for reminder "${reminderId}":`,
              error
            );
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

      await saveReminder({
        id: reminderId,
        name: name.trim(),
        category,
        expiryDate: formatDate(expiryDate),
        reminderDate: firstAlert
          ? formatDateTime(new Date(firstAlert.scheduledDate))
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
    } catch (error) {
      const failedCancellations =
        await cancelReminderNotifications(scheduledNotificationIds);

      console.error("Failed to save reminder:", error);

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
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace("/")}>
          <Text style={styles.back}>‹</Text>
        </Pressable>

        <Text style={styles.title}>Add Reminder</Text>

        <View style={{ width: 30 }} />
      </View>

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
                >
                    <Text style={styles.categoryIcon}>{item.icon}</Text>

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

          <Text style={styles.calendarIcon}>📅</Text>
        </Pressable>

        {showExpiryPicker && (
          <DateTimePicker
            value={expiryDate || new Date()}
            mode="date"
            display={Platform.OS === "ios" ? "spinner" : "default"}
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowExpiryPicker(false);

              if (selectedDate) {
                setExpiryDate(selectedDate);
                }
            }}
          />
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
              >
                <Text
                  style={[
                    styles.presetText,
                    selected && styles.presetTextSelected,
                  ]}
                >
                  {days} days before {selected ? "✓" : ""}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Custom Alerts</Text>

        {customAlerts.map((alert) => (
          <View key={alert.id} style={styles.customAlertRow}>
            <Pressable
              style={styles.customAlertToggle}
              onPress={() => toggleCustomAlert(alert.id)}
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
        >
          <Text style={styles.dateText}>
            {formatDate(customAlertDate)}
          </Text>
          <Text style={styles.calendarIcon}>📅</Text>
        </Pressable>

        <Pressable
          style={[styles.dateInput, { marginTop: 10 }]}
          onPress={() => setShowCustomTimePicker(true)}
        >
          <Text style={styles.dateText}>
            {customAlertDate.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
          <Text style={styles.calendarIcon}>🕐</Text>
        </Pressable>

        {showCustomDatePicker && (
          <DateTimePicker
            value={customAlertDate}
            mode="date"
            display={Platform.OS === "ios" ? "spinner" : "default"}
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowCustomDatePicker(false);

              if (selectedDate) {
                const updated = new Date(customAlertDate);
                updated.setFullYear(
                  selectedDate.getFullYear(),
                  selectedDate.getMonth(),
                  selectedDate.getDate()
                );
                setCustomAlertDate(updated);
              }
            }}
          />
        )}

        {showCustomTimePicker && (
          <DateTimePicker
            value={customAlertDate}
            mode="time"
            display={Platform.OS === "ios" ? "spinner" : "default"}
            onChange={(event, selectedTime) => {
              setShowCustomTimePicker(false);

              if (selectedTime) {
                const updated = new Date(customAlertDate);
                updated.setHours(
                  selectedTime.getHours(),
                  selectedTime.getMinutes(),
                  0,
                  0
                );
                setCustomAlertDate(updated);
              }
            }}
          />
        )}

        <Pressable
          style={styles.addCustomButton}
          onPress={addCustomAlert}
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
        >
            <Text style={styles.saveButtonText}>
                {saving ? "Saving..." : "Save Reminder"}
            </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F8FA",
    paddingHorizontal: 20,
  },

  header: {
    paddingTop: 55,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  back: {
    fontSize: 40,
    color: "#111",
    lineHeight: 40,
  },

  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111",
  },

  subtitle: {
    color: "#777",
    fontSize: 15,
    marginTop: 12,
    marginBottom: 30,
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
});