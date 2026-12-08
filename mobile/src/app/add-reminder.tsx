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
import { useState } from "react";
import { router } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { saveReminder } from "@/storage/reminders";
import { scheduleReminderNotification } from "@/storage/notifications";

export default function AddReminderScreen() {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [reminderDate, setReminderDate] = useState<Date | null>(null);


  const [showExpiryPicker, setShowExpiryPicker] = useState(false);
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showReminderTimePicker, setShowReminderTimePicker] =
    useState(false);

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
    if (!name.trim()) {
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
    if (reminderDate && reminderDate > expiryDate) {
        Alert.alert(
            "Invalid reminder date",
            "The reminder date cannot be after the expiry date."
        );
        return;
    }
    setSaving(true);
    try {
      const reminderId = Date.now().toString();

      let notificationId: string | undefined;

      if (reminderDate) {
        notificationId =
            (await scheduleReminderNotification(
            name,
            reminderDate,
            reminderId
            )) ?? undefined;
      }

      await saveReminder({
        id: reminderId,
        name,
        category,
        expiryDate: formatDate(expiryDate),
        reminderDate: reminderDate
            ? formatDateTime(reminderDate)
            : undefined,
        notificationId,
      });

      Alert.alert(
        "Reminder Added",
        `${name} has been added successfully.`,
        [
          {
            text: "OK",
            onPress: () => router.replace("/"),
          },
        ]
      );
    } catch (error) {
        setSaving(false);
        console.error("Failed to save reminder:", error);

        Alert.alert(
            "Error",
            "Unable to save the reminder. Please try again."
        );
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

                if (reminderDate && reminderDate > selectedDate) {
                    setReminderDate(null);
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
            display={Platform.OS === "ios" ? "spinner" : "default"}
            minimumDate={new Date()}
            onChange={(event, selectedDate) => {
              setShowReminderPicker(false);

              if (selectedDate) {
                setReminderDate(selectedDate);
              }
            }}
          />
        )}

        {reminderDate && (
  <>
    <Text style={styles.label}>Reminder Time</Text>

    <Pressable
      style={styles.dateInput}
      onPress={() => setShowReminderTimePicker(true)}
    >
      <Text style={styles.dateText}>
        {reminderDate.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </Text>

      <Text style={styles.calendarIcon}>🕐</Text>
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
        const updatedDate = new Date(reminderDate);

        updatedDate.setHours(
          selectedTime.getHours()
        );

        updatedDate.setMinutes(
          selectedTime.getMinutes()
        );

        updatedDate.setSeconds(0);
        updatedDate.setMilliseconds(0);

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
});