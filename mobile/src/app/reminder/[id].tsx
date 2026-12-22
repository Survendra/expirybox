import {
  StyleSheet,
} from "react-native";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useState, useCallback } from "react";
import {
  getReminderById,
  deleteReminder,
  type Reminder,
} from "@/storage/reminders";

import { parseStoredAlertDate } from "@/storage/backup-domain";
import { cancelReminderNotifications } from "@/storage/notifications";
import {
  AppAlert as Alert,
  AppLoadingText,
  AppPressable as Pressable,
  AppSafeAreaView as SafeAreaView,
  AppScrollView as ScrollView,
  AppScreenHeader,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";

function getExpiryMessage(expiryDate: string): string {
  const [datePart] = expiryDate.split(" ");

  const [day, month, year] = datePart
    .split("/")
    .map(Number);

  const expiry = Date.UTC(year, month - 1, day);

  const now = new Date();

  const today = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const differenceInDays = Math.round(
    (expiry - today) / (1000 * 60 * 60 * 24)
  );

  if (differenceInDays === 0) {
    return "Expires today";
  }

  if (differenceInDays < 0) {
    const daysAgo = Math.abs(differenceInDays);

    return daysAgo === 1
      ? "Expired 1 day ago"
      : `Expired ${daysAgo} days ago`;
  }

  return differenceInDays === 1
    ? "Expires in 1 day"
    : `Expires in ${differenceInDays} days`;
}

function getExpiryStatus(expiryDate: string) {
  const [datePart] = expiryDate.split(" ");

  const [day, month, year] = datePart
    .split("/")
    .map(Number);

  const expiry = Date.UTC(year, month - 1, day);

  const now = new Date();

  const today = Date.UTC(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  );

  const differenceInDays = Math.round(
    (expiry - today) / (1000 * 60 * 60 * 24)
  );

  if (differenceInDays < 0) {
    return {
      label: "Expired",
      backgroundColor: "#FFECEC",
      color: "#D32F2F",
    };
  }

  if (differenceInDays <= 30) {
    return {
      label: "Expiring Soon",
      backgroundColor: "#FFF4E0",
      color: "#D88900",
    };
  }

  return {
    label: "Active",
    backgroundColor: "#E8F7EF",
    color: "#16834A",
  };
}

function getCategoryIcon(category: string) {
  const icons: Record<string, string> = {
    Insurance: "🛡️",
    Documents: "📄",
    Cards: "💳",
    Vehicle: "🚗",
    Warranty: "💻",
    Subscription: "📺",
    Rent: "🏠",
    Certificate: "🎓",
    Membership: "⭐",
    Domain: "🌐",
    Other: "📦",
  };

  return icons[category] ?? "📦";
}

export default function ReminderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [reminder, setReminder] = useState<Reminder | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadReminder = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!id) {
        setReminder(undefined);
        setLoading(false);
        return;
      }

      setLoading(true);
      setLoadError(false);

      try {
        const data = await getReminderById(id);
        if (isActive()) setReminder(data);
      } catch {
        console.error("Failed to load reminder.");
        if (isActive()) setLoadError(true);
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [id]
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadReminder(() => active);

      return () => {
        active = false;
      };
    }, [loadReminder])
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <View style={styles.center}>
          <AppLoadingText>Loading...</AppLoadingText>
        </View>
      </SafeAreaView>
    );
  }

  if (!reminder) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <View style={styles.center}>
          <Text style={styles.errorTitle}>
            {loadError ? "Unable to load reminder" : "Reminder not found"}
          </Text>
          <Text style={styles.errorMessage}>
            {loadError
              ? "Check your storage and try again."
              : "This reminder may have been deleted."}
          </Text>

          <Pressable
            style={styles.backButton}
            onPress={() => {
              if (loadError) {
                void loadReminder();
              } else {
                router.replace("/");
              }
            }}
          >
            <Text style={styles.backButtonText}>
              {loadError ? "Retry" : "Go Back"}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const expiryStatus = getExpiryStatus(reminder.expiryDate);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <ScrollView style={styles.container}>
        <AppScreenHeader
          title="Reminder Details"
          onBack={() => router.replace("/")}
        />

        <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Text style={styles.icon} accessible={false}>
            {getCategoryIcon(reminder.category)}
          </Text>
        </View>

        <Text style={styles.name} translate={false}>
          {reminder.name}
        </Text>

        <Text style={styles.category}>
          {reminder.category}
        </Text>

        <View style={styles.infoCard}>
          <Text style={styles.label}>Expiry Date</Text>

          <Text style={styles.value}>
            {reminder.expiryDate}
          </Text>

          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: expiryStatus.backgroundColor,
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                {
                  color: expiryStatus.color,
                },
              ]}
            >
              {expiryStatus.label}
            </Text>
          </View>

          <Text
            style={[
              styles.expiryMessage,
              {
                color: expiryStatus.color,
              },
            ]}
          >
            {getExpiryMessage(reminder.expiryDate)}
          </Text>

          {(reminder.alerts ?? []).length > 0 && (
            <>
              <View style={styles.divider} />

              <Text style={styles.label}>Reminder Alerts</Text>

              {reminder.alerts!.map((alert) => {
                const alertDate = parseStoredAlertDate(alert.scheduledDate);

                return (
                  <View
                    key={alert.id}
                    style={{
                      marginTop: 10,
                      padding: 12,
                      backgroundColor: "#F7F8FA",
                      borderRadius: 10,
                    }}
                  >
                    <Text style={styles.value}>
                      🔔 {alert.type === "preset"
                        ? `${alert.offsetDays} ${alert.offsetDays === 1 ? "day" : "days"} before expiry`
                        : "Custom alert"}
                    </Text>

                    <Text style={{ color: "#555555", marginBottom: 5 }}>
                      {alertDate
                        ? `${alertDate.toLocaleDateString()} at ${alertDate.toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}`
                        : alert.scheduledDate}
                    </Text>

                    <Text
                      style={{
                        color: alert.enabled ? "#16834A" : "#777777",
                        fontWeight: "600",
                      }}
                    >
                      {alert.enabled ? "Enabled" : "Disabled"}
                    </Text>
                  </View>
                );
              })}
            </>
          )}
        </View>

        <Pressable
            style={styles.editButton}
            onPress={() =>
                router.push({
                    pathname: "/edit-reminder",
                    params: { id: reminder.id },
                })
            }
            >
            <Text style={styles.editButtonText}>
                {expiryStatus.label === "Expired" ? "Renew" : "Edit Reminder"}
            </Text>
        </Pressable>

        <Pressable
          style={[
            styles.deleteButton,
            deleting && { opacity: 0.6 },
          ]}
          disabled={deleting}
          accessibilityState={{ busy: deleting, disabled: deleting }}
          onPress={() =>
            Alert.alert(
              "Delete Reminder",
              "Are you sure you want to delete this reminder?",
              [
                {
                  text: "Cancel",
                  style: "cancel",
                },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: async () => {
                    if (deleting) return;
                    setDeleting(true);

                    try {
                     const notificationIds = [
                        ...(reminder.alerts ?? [])
                          .map((alert) => alert.notificationId)
                          .filter((value): value is string => Boolean(value)),
                      ];

                      // Include the legacy notification ID if it isn't already listed.
                      if (
                        reminder.notificationId &&
                        !notificationIds.includes(reminder.notificationId)
                      ) {
                        notificationIds.push(reminder.notificationId);
                      }

                      const failedCancellations =
                        await cancelReminderNotifications(notificationIds);

                      if (failedCancellations.length > 0) {
                        throw new Error(
                          "Some notifications could not be canceled. The reminder was not deleted; please try again."
                        );
                      }

                      await deleteReminder(reminder.id);

                      Alert.alert(
                        "Deleted",
                        "Reminder deleted successfully.",
                        [
                          {
                            text: "OK",
                            onPress: () => router.replace("/"),
                          },
                        ]
                      );
                    } catch (error) {
                      console.error("Failed to delete reminder.");
                      setDeleting(false);

                      Alert.alert(
                        "Error",
                        error instanceof Error
                          ? error.message
                          : "Unable to delete the reminder."
                      );
                    }
                  },
                },
              ]
            )
          }
        >
          <Text style={styles.deleteButtonText}>
            {deleting ? "Deleting..." : "Delete Reminder"}
          </Text>
        </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F7F8FA",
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

  content: {
    paddingVertical: 12,
  },

  iconContainer: {
    width: 70,
    height: 70,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 16,
  },

  icon: {
    fontSize: 32,
  },

  name: {
    fontSize: 26,
    fontWeight: "700",
    color: "#111111",
    textAlign: "center",
  },

  category: {
    fontSize: 15,
    color: "#777777",
    textAlign: "center",
    marginTop: 6,
  },

  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    marginTop: 30,
  },

  label: {
    fontSize: 13,
    color: "#777777",
    marginBottom: 5,
  },

  value: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111111",
    marginBottom: 10,
  },

  deleteButton: {
    marginTop: 20,
    backgroundColor: "#FFECEC",
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: "center",
  },

  deleteButtonText: {
    color: "#D32F2F",
    fontSize: 16,
    fontWeight: "600",
  },

  errorTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 20,
  },
  errorMessage: {
    fontSize: 14,
    color: "#666666",
    marginTop: 8,
    marginBottom: 18,
    textAlign: "center",
  },

  backButton: {
    backgroundColor: "#111111",
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },

  backButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
  },

  editButton: {
  marginTop: 20,
  backgroundColor: "#111111",
  paddingVertical: 15,
  borderRadius: 12,
  alignItems: "center",
},

editButtonText: {
  color: "#FFFFFF",
  fontSize: 16,
  fontWeight: "600",
},

statusBadge: {
  alignSelf: "flex-start",
  paddingHorizontal: 14,
  paddingVertical: 7,
  borderRadius: 20,
  marginTop: 2,
},

statusBadgeText: {
  fontSize: 13,
  fontWeight: "700",
},

expiryMessage: {
  fontSize: 17,
  fontWeight: "600",
  marginTop: 10,
},

divider: {
  height: 1,
  backgroundColor: "#EEEEEE",
  marginVertical: 20,
},

categoryRow: {
  flexDirection: "row",
  alignItems: "center",
},

notificationIcon: {
  fontSize: 14,
  marginLeft: 6,
},
});