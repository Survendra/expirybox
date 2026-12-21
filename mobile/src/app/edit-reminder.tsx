import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  useColorScheme,
} from "react-native";
import * as Crypto from "expo-crypto";
import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";

import { useAppPreferences } from "@/components/app-preferences-provider";
import { isAfterCalendarDay } from "@/storage/backup-domain";
import {
  AppAlert as Alert,
  AppLoadingText,
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppSafeAreaView as SafeAreaView,
  AppScreenHeader,
  AppText as Text,
  AppTextInput as TextInput,
  AppView as View,
} from "@/components/app-primitives";
import {
  getReminderById,
  updateReminder,
  type Reminder,
  type ReminderAlert,
} from "@/storage/reminders";

import {
  scheduleReminderAlertNotification,
  cancelReminderNotifications,
  requestExactAlarmPermission,
  requestNotificationPermission,
} from "@/storage/notifications";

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

function parseDate(dateString: string): Date {
  const [datePart, timePart] = dateString.split(" ");

  const [day, month, year] = datePart
    .split("/")
    .map(Number);

  if (timePart) {
    const [hours, minutes] = timePart
      .split(":")
      .map(Number);

    return new Date(
      year,
      month - 1,
      day,
      hours,
      minutes
    );
  }

  return new Date(year, month - 1, day);
}

export default function EditReminderScreen() {
  const colorScheme = useColorScheme();
  const { preferences } = useAppPreferences();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [reminder, setReminder] = useState<Reminder | undefined>();
  const [loadedReminderId, setLoadedReminderId] = useState<string>();
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");

  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [alerts, setAlerts] = useState<ReminderAlert[]>([]);
  const [editingCustomAlertId, setEditingCustomAlertId] = useState<string | null>(null);
  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCustomDatePicker, setShowCustomDatePicker] = useState(false);
  const [showCustomTimePicker, setShowCustomTimePicker] = useState(false);

  const [customAlertDate, setCustomAlertDate] = useState<Date>(() => {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    date.setHours(9, 0, 0, 0);
    return date;
  });

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  useEffect(() => {
    let active = true;

    const loadReminder = async () => {
      if (!id) return;

      setLoadError(false);

      try {
        const data = await getReminderById(id);
        if (!active) return;

        if (!data) {
          Alert.alert("Error", "Reminder not found.", [
            {
              text: "OK",
              onPress: () => router.replace("/"),
            },
          ]);
          return;
        }

        setReminder(data);
        setLoadedReminderId(id);
        setName(data.name);
        setCategory(data.category);

        setExpiryDate(parseDate(data.expiryDate));
        setAlerts(data.alerts ?? []);
      } catch {
        if (!active) return;
        console.error("Failed to load reminder.");
        setLoadError(true);
      }
    };

    void loadReminder();

    return () => {
      active = false;
    };
  }, [id, loadAttempt]);

  function formatDate(date: Date | null): string {
    if (!date) return "";

    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
  }

  function formatDateTime(date: Date | null): string {
    if (!date) return "";

    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }

  const handleUpdate = async () => {
    if (!reminder || saving) return;

    const trimmedName = name.trim();

    if (!trimmedName) {
      Alert.alert("Missing item name", "Please enter what you want to remember.");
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

    const now = new Date();

    // Recalculate preset dates; preserve custom dates.
    const updatedAlerts = alerts.map((alert) => {
      if (alert.type !== "preset" || alert.offsetDays === undefined) {
        return alert;
      }

      const date = new Date(expiryDate);
      date.setDate(date.getDate() - alert.offsetDays);
      date.setHours(9, 0, 0, 0);

      return {
        ...alert,
        scheduledDate: date.toISOString(),
      };
    });

    for (const alert of updatedAlerts) {
      if (!alert.enabled) continue;

      const alertDate = new Date(alert.scheduledDate);

      if (Number.isNaN(alertDate.getTime()) || alertDate <= now) {
        Alert.alert(
          "Invalid alert",
          "An enabled alert is in the past. Disable or update it before saving."
        );
        return;
      }

      if (isAfterCalendarDay(alertDate, expiryDate)) {
        Alert.alert(
          "Invalid alert",
          "An alert cannot be after the expiry date."
        );
        return;
      }
    }

    setSaving(true);

    const newNotificationIds: string[] = [];
    let notificationsUnavailable = 0;
    const oldNotificationIds = (reminder.alerts ?? [])
      .map((alert) => alert.notificationId)
      .filter((value): value is string => Boolean(value));

    try {
      const finalAlerts: ReminderAlert[] = [];
      let alertsCanBeScheduled = preferences.notificationsEnabled;

      if (
        alertsCanBeScheduled &&
        updatedAlerts.some((alert) => alert.enabled)
      ) {
        try {
          alertsCanBeScheduled = await requestNotificationPermission();
          if (alertsCanBeScheduled) {
            alertsCanBeScheduled = await requestExactAlarmPermission();
          }
        } catch {
          console.error("Unable to request reminder notification permissions.");
          alertsCanBeScheduled = false;
        }
      }

      for (const alert of updatedAlerts) {
        let notificationId: string | undefined;

        if (alert.enabled && alertsCanBeScheduled) {
          try {
            notificationId = await scheduleReminderAlertNotification(
              trimmedName,
              new Date(alert.scheduledDate),
              reminder.id,
              alert.type
            ) ?? undefined;
          } catch {
            console.error("Failed to schedule a reminder alert.");
          }
        }

        if (alert.enabled) {
          if (notificationId) {
            newNotificationIds.push(notificationId);
          } else {
            notificationsUnavailable += 1;
          }
        }

        finalAlerts.push({
          ...alert,
          notificationId,
        });
      }

      const firstEnabled = finalAlerts.find((alert) => alert.enabled);

      const updatedReminder: Reminder = {
        ...reminder,
        name: trimmedName,
        category,
        expiryDate: formatDate(expiryDate),
        reminderDate: firstEnabled
          ? formatDateTime(new Date(firstEnabled.scheduledDate))
          : undefined,
        notificationId: firstEnabled?.notificationId,
        alerts: finalAlerts,
      };

      await updateReminder(updatedReminder);

      setReminder(updatedReminder);
      setAlerts(finalAlerts);

      // Cancel old notifications only after the database update succeeds.
      const failedCancellations =
        await cancelReminderNotifications(oldNotificationIds);
      const warnings: string[] = [];

      if (notificationsUnavailable > 0) {
        warnings.push(
          `${notificationsUnavailable} alert(s) could not be scheduled. Check notification permission and settings.`
        );
      }

      if (failedCancellations.length > 0) {
        warnings.push(
          "Some previous notifications could not be canceled and may still fire."
        );
      }

      Alert.alert(
        "Updated",
        ["Reminder updated successfully.", ...warnings].join("\n"),
        [
          {
            text: "OK",
            onPress: goBack,
          },
        ]
      );
    } catch {
      console.error("Failed to update reminder.");

      // Keep the old notifications active if the update fails.
      const failedCancellations =
        await cancelReminderNotifications(newNotificationIds);

      Alert.alert(
        "Error",
        `Unable to update the reminder. Please try again.${
          failedCancellations.length > 0
            ? " Some new notifications could not be canceled."
            : ""
        }`
      );
    } finally {
      setSaving(false);
    }
  };

  if (!id) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <View style={styles.center}>
          <Text style={styles.title}>Reminder not found</Text>
          <Text style={styles.subtitle}>No reminder ID was provided.</Text>
          <Pressable onPress={() => router.replace("/")}>
            <Text style={styles.back}>Go to reminders</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!reminder || loadedReminderId !== id) {
    if (loadError) {
      return (
        <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
          <View style={styles.center}>
            <Text style={styles.title}>Unable to load reminder</Text>
            <Text style={styles.subtitle}>
              Check your storage and try again.
            </Text>
            <Pressable onPress={() => setLoadAttempt((attempt) => attempt + 1)}>
              <Text style={styles.back}>Retry</Text>
            </Pressable>
            <Pressable onPress={goBack}>
              <Text style={styles.back}>Go to reminders</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }

    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <View style={styles.center}>
          <AppLoadingText>Loading...</AppLoadingText>
        </View>
      </SafeAreaView>
    );
  }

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
        <AppScreenHeader title="Edit Reminder" onBack={goBack} />

        <Text style={styles.subtitle}>
          Update your reminder details.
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
          <DateTimePicker
            value={expiryDate || new Date()}
            mode="date"
            themeVariant={colorScheme === "dark" ? "dark" : "light"}
            display={
              Platform.OS === "ios"
                ? "spinner"
                : "default"
            }
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowExpiryPicker(false);

              if (selectedDate) {
                // Preserve the existing time if there is one.
                if (expiryDate) {
                  selectedDate.setHours(
                    expiryDate.getHours(),
                    expiryDate.getMinutes(),
                    0,
                    0
                  );
                }

                setExpiryDate(selectedDate);
              }
            }}
          />
        )}

        <Text style={styles.label}>Reminder Alerts</Text>

        <Text style={styles.placeholderText}>
          Choose multiple alerts for this reminder.
        </Text>

        {/* Preset alerts */}
        <Text style={styles.label}>Preset Alerts</Text>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {[30, 14, 7, 1].map((days) => {
            const isSelected = alerts.some(
              (alert) => alert.type === "preset" && alert.offsetDays === days
            );

            return (
              <Pressable
                key={days}
                style={[
                  styles.dateInput,
                  {
                    paddingHorizontal: 14,
                    opacity: isSelected ? 0.5 : 1,
                  },
                ]}
                disabled={isSelected}
                accessibilityState={{ selected: isSelected, disabled: isSelected }}
                onPress={() => {
                  if (!expiryDate) return;

                  const scheduledDate = new Date(expiryDate);
                  scheduledDate.setDate(scheduledDate.getDate() - days);
                  scheduledDate.setHours(9, 0, 0, 0);

                  if (scheduledDate <= new Date()) {
                    Alert.alert(
                      "Invalid alert",
                      `The ${days}-day alert would be in the past.`
                    );
                    return;
                  }

                  setAlerts((previous) => [
                    ...previous,
                    {
                      id: `preset-${reminder?.id}-${days}`,
                      reminderId: reminder!.id,
                      type: "preset",
                      offsetDays: days,
                      scheduledDate: scheduledDate.toISOString(),
                      enabled: true,
                    },
                  ]);
                }}
              >
                <Text style={styles.dateText}>
                  {isSelected ? "✓ " : "+ "}
                  {days} days before
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Existing alerts */}
        <Text style={styles.label}>Your Alerts</Text>

        {alerts.length === 0 ? (
          <Text style={styles.placeholderText}>
            No alerts added yet.
          </Text>
        ) : (
          alerts.map((alert) => {
            const alertDate = new Date(alert.scheduledDate);

            return (
              <View
                key={alert.id}
                style={{
                  padding: 12,
                  marginBottom: 10,
                  borderWidth: 1,
                  borderColor: "#D1D5DB",
                  borderRadius: 10,
                  gap: 8,
                }}
              >
                <Text style={styles.dateText}>
                  {alert.type === "preset"
                    ? `${alert.offsetDays} days before expiry`
                    : "Custom alert"}
                </Text>

                <Text style={styles.placeholderText}>
                  {alertDate.toLocaleDateString()} at{" "}
                  {alertDate.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </Text>

                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                  <Pressable
                    accessibilityRole="switch"
                    accessibilityLabel={`${alert.enabled ? "Disable" : "Enable"} ${alert.type === "preset" ? `${alert.offsetDays}-day` : "custom"} alert`}
                    accessibilityState={{ checked: alert.enabled }}
                    onPress={() => {
                      setAlerts((previous) =>
                        previous.map((item) =>
                          item.id === alert.id
                            ? { ...item, enabled: !item.enabled }
                            : item
                        )
                      );
                    }}
                  >
                    <Text style={styles.dateText}>
                      {alert.enabled ? "Disable" : "Enable"}
                    </Text>
                  </Pressable>

                  {alert.type === "custom" && (
                    <Pressable
                      accessibilityLabel="Edit custom alert"
                      onPress={() => {
                        setEditingCustomAlertId(alert.id);
                        setCustomAlertDate(new Date(alert.scheduledDate));
                        setShowCustomDatePicker(true);
                      }}
                    >
                      <Text style={styles.dateText}>Edit</Text>
                    </Pressable>
                  )}

                  <Pressable
                    accessibilityLabel="Remove alert"
                    onPress={() => {
                      setAlerts((previous) =>
                        previous.filter((item) => item.id !== alert.id)
                      );
                    }}
                  >
                    <Text style={{ color: "#DC2626", fontWeight: "600" }}>
                      Remove
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        {/* Add custom alert */}
        <Text style={styles.label}>Custom Alert</Text>

        <Pressable
          style={styles.dateInput}
          accessibilityLabel="Add custom alert"
          onPress={() => {
            setEditingCustomAlertId(null);
            setCustomAlertDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
            setShowCustomDatePicker(true);
          }}
        >
          <Text style={styles.dateText}>+ Add Custom Alert</Text>
        </Pressable>

        {showCustomDatePicker && (
          <DateTimePicker
            value={customAlertDate}
            mode="date"
            themeVariant={colorScheme === "dark" ? "dark" : "light"}
            display={Platform.OS === "ios" ? "spinner" : "default"}
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowCustomDatePicker(false);

              if (event.type === "dismissed" || !selectedDate) return;

              const updatedDate = new Date(customAlertDate);
              updatedDate.setFullYear(
                selectedDate.getFullYear(),
                selectedDate.getMonth(),
                selectedDate.getDate()
              );

              setCustomAlertDate(updatedDate);
              setShowCustomTimePicker(true);
            }}
          />
        )}

        {showCustomTimePicker && (
          <DateTimePicker
            value={customAlertDate}
            mode="time"
            themeVariant={colorScheme === "dark" ? "dark" : "light"}
            display={Platform.OS === "ios" ? "spinner" : "default"}
            onChange={(event, selectedTime) => {
              setShowCustomTimePicker(false);

              if (event.type === "dismissed" || !selectedTime) return;

              const updatedDate = new Date(customAlertDate);
              updatedDate.setHours(
                selectedTime.getHours(),
                selectedTime.getMinutes(),
                0,
                0
              );

              setCustomAlertDate(updatedDate);

              if (editingCustomAlertId) {
                setAlerts((previous) =>
                  previous.map((alert) =>
                    alert.id === editingCustomAlertId
                      ? {
                          ...alert,
                          scheduledDate: updatedDate.toISOString(),
                        }
                      : alert
                  )
                );

                setEditingCustomAlertId(null);
                return;
              }

              if (updatedDate <= new Date()) {
                Alert.alert("Invalid date", "Please choose a future date and time.");
                return;
              }

              if (expiryDate && isAfterCalendarDay(updatedDate, expiryDate)) {
                Alert.alert(
                  "Invalid date",
                  "The alert cannot be after the expiry date."
                );
                return;
              }

              setAlerts((previous) => [
                ...previous,
                {
                  id: `custom-${Crypto.randomUUID()}`,
                  reminderId: reminder!.id,
                  type: "custom",
                  scheduledDate: updatedDate.toISOString(),
                  enabled: true,
                },
              ]);
            }}
          />
        )}

        <Pressable
          style={[
            styles.saveButton,
            saving && styles.saveButtonDisabled,
          ]}
          onPress={handleUpdate}
          disabled={saving}
          accessibilityState={{ busy: saving, disabled: saving }}
        >
          <Text style={styles.saveButtonText}>
            {saving ? "Saving..." : "Save Changes"}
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

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F7F8FA",
  },

  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111111",
  },

  back: {
    color: "#208AEF",
    fontSize: 15,
    fontWeight: "600",
    paddingVertical: 12,
  },

  subtitle: {
    fontSize: 15,
    color: "#777777",
    marginBottom: 20,
  },

  form: {
    paddingBottom: 40,
  },

  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333333",
    marginBottom: 8,
    marginTop: 15,
  },

  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E5E9",
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 15,
  },

  categoryContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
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

  dateInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E5E9",
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  dateText: {
    fontSize: 15,
    color: "#111111",
  },

  placeholderText: {
    fontSize: 15,
    color: "#999999",
  },

  calendarIcon: {
    fontSize: 18,
  },

  saveButton: {
    backgroundColor: "#111111",
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 30,
  },

  saveButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },

  saveButtonDisabled: {
  opacity: 0.6,
},
});