import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";

import {
  getReminderById,
  updateReminder,
  type Reminder,
} from "@/storage/reminders";

import {
  scheduleReminderNotification,
  cancelReminderNotification,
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

export default function EditReminderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [reminder, setReminder] = useState<Reminder | undefined>();

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");

  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [reminderDate, setReminderDate] = useState<Date | null>(null);

  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showReminderTimePicker, setShowReminderTimePicker] =
    useState(false);

  useEffect(() => {
    const loadReminder = async () => {
      if (!id) return;

      try {
        const data = await getReminderById(id);

        if (!data) {
          Alert.alert("Error", "Reminder not found.", [
            {
              text: "OK",
              onPress: () => router.back(),
            },
          ]);
          return;
        }

        setReminder(data);
        setName(data.name);
        setCategory(data.category);

        setExpiryDate(parseDate(data.expiryDate));

        if (data.reminderDate) {
          setReminderDate(parseDate(data.reminderDate));
        }
      } catch (error) {
        console.error("Failed to load reminder:", error);

        Alert.alert(
          "Error",
          "Unable to load the reminder."
        );
      }
    };

    void loadReminder();
  }, [id]);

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
      Alert.alert(
        "Missing item name",
        "Please enter what you want to remember."
      );
      return;
    }

    if (!category) {
      Alert.alert(
        "Missing category",
        "Please select a category."
      );
      return;
    }

    if (!expiryDate) {
      Alert.alert(
        "Missing expiry date",
        "Please select an expiry date."
      );
      return;
    }

    if (reminderDate) {
      const reminderDay = new Date(
        reminderDate.getFullYear(),
        reminderDate.getMonth(),
        reminderDate.getDate()
      );

      const expiryDay = new Date(
        expiryDate.getFullYear(),
        expiryDate.getMonth(),
        expiryDate.getDate()
      );

      if (reminderDay > expiryDay) {
        Alert.alert(
          "Invalid reminder date",
          "The reminder date cannot be after the expiry date."
        );
        return;
      }
    }

    setSaving(true);

    try {
      let replacementNotificationId: string | undefined;

      try {
        if (reminderDate) {
          replacementNotificationId =
            (await scheduleReminderNotification(
              trimmedName,
              reminderDate,
              reminder.id
            )) ?? undefined;
        }

        const updatedReminder: Reminder = {
          id: reminder.id,
          name: trimmedName,
          category,
          expiryDate: formatDate(expiryDate),
          reminderDate: reminderDate
            ? formatDateTime(reminderDate)
            : undefined,
          notificationId: replacementNotificationId,
        };

        await updateReminder(updatedReminder);
        setReminder(updatedReminder);
      } catch (error) {
        console.error("Failed to update reminder:", error);

        if (replacementNotificationId) {
          try {
            await cancelReminderNotification(
              replacementNotificationId
            );
          } catch (cleanupError) {
            console.error(
              "Failed to cancel replacement notification:",
              cleanupError
            );
          }
        }

        Alert.alert(
          "Error",
          "Unable to update the reminder. Please try again."
        );
        return;
      }

      let previousNotificationCancelFailed = false;

      if (
        reminder.notificationId &&
        reminder.notificationId !== replacementNotificationId
      ) {
        try {
          await cancelReminderNotification(reminder.notificationId);
        } catch (error) {
          previousNotificationCancelFailed = true;
          console.error(
            "Failed to cancel previous notification:",
            error
          );
        }
      }

      const messages = [];

      if (reminderDate && !replacementNotificationId) {
        messages.push(
          "Notification permission is unavailable."
        );
      }

      if (previousNotificationCancelFailed) {
        messages.push(
          "The previous notification could not be canceled."
        );
      }

      Alert.alert(
        "Updated",
        messages.length > 0
          ? `Reminder updated, but ${messages.join(" ")}`
          : "Reminder updated successfully.",
        [
          {
            text: "OK",
            onPress: () => router.back(),
          },
        ]
      );
    } finally {
      setSaving(false);
    }
  };

  if (!reminder) {
    return (
      <View style={styles.center}>
        <Text>Loading...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>‹</Text>
        </Pressable>

        <Text style={styles.title}>Edit Reminder</Text>

        <View style={{ width: 30 }} />
      </View>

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
                <Text style={styles.categoryIcon}>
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

                if (reminderDate) {
                  const reminderDay = new Date(
                    reminderDate.getFullYear(),
                    reminderDate.getMonth(),
                    reminderDate.getDate()
                  );

                  const expiryDay = new Date(
                    selectedDate.getFullYear(),
                    selectedDate.getMonth(),
                    selectedDate.getDate()
                  );

                  if (reminderDay > expiryDay) {
                    setReminderDate(null);
                  }
                }
              }
            }}
          />
        )}

        <Text style={styles.label}>Remind me on (Optional)</Text>

        <Pressable
          style={styles.dateInput}
          onPress={() => setShowReminderPicker(true)}
        >
          <Text
            style={
              reminderDate
                ? styles.dateText
                : styles.placeholderText
            }
          >
            {reminderDate
              ? formatDate(reminderDate)
              : "Select reminder date"}
          </Text>

          <Text style={styles.calendarIcon}>🔔</Text>
        </Pressable>

        {showReminderPicker && (
          <DateTimePicker
            value={reminderDate || new Date()}
            mode="date"
            display={
              Platform.OS === "ios"
                ? "spinner"
                : "default"
            }
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowReminderPicker(false);

              if (selectedDate) {
                const updatedDate = new Date(
                  selectedDate
                );

                // Preserve existing reminder time
                // when changing the date.
                if (reminderDate) {
                  updatedDate.setHours(
                    reminderDate.getHours(),
                    reminderDate.getMinutes(),
                    0,
                    0
                  );
                } else {
                  // Default time for a newly selected
                  // reminder date.
                  updatedDate.setHours(
                    new Date().getHours(),
                    new Date().getMinutes(),
                    0,
                    0
                  );
                }

                setReminderDate(updatedDate);
              }
            }}
          />
        )}

        {reminderDate && (
          <>
            <Text style={styles.label}>
              Reminder Time
            </Text>

            <Pressable
              style={styles.dateInput}
              onPress={() =>
                setShowReminderTimePicker(true)
              }
            >
              <Text style={styles.dateText}>
                {reminderDate.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>

              <Text style={styles.calendarIcon}>
                🕐
              </Text>
            </Pressable>
          </>
        )}

        {showReminderTimePicker && reminderDate && (
          <DateTimePicker
            value={reminderDate}
            mode="time"
            display={
              Platform.OS === "ios"
                ? "spinner"
                : "default"
            }
            onChange={(event, selectedTime) => {
              setShowReminderTimePicker(false);

              if (selectedTime) {
                const updatedDate = new Date(
                  reminderDate
                );

                updatedDate.setHours(
                  selectedTime.getHours(),
                  selectedTime.getMinutes(),
                  0,
                  0
                );

                setReminderDate(updatedDate);
              }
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
        >
          <Text style={styles.saveButtonText}>
            {saving ? "Saving..." : "Save Changes"}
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
  },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F7F8FA",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 55,
    paddingBottom: 20,
  },

  back: {
    fontSize: 36,
    color: "#111111",
  },

  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111111",
  },

  subtitle: {
    fontSize: 15,
    color: "#777777",
    paddingHorizontal: 20,
    marginBottom: 20,
  },

  form: {
    paddingHorizontal: 20,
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