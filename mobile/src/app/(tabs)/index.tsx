import { StyleSheet, Text, View, Pressable, ScrollView } from "react-native";
import { useState, useCallback } from "react";
import { getReminders, Reminder } from "@/storage/reminders";
import { useFocusEffect, router } from "expo-router";

function getGreeting() {
  const hour = new Date().getHours();

  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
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

function getExpiryText(expiryDate: string) {
  const [day, month, year] = expiryDate.split("/").map(Number);

  const today = new Date();
  const expiry = new Date(year, month - 1, day);

  const difference = expiry.getTime() - today.getTime();
  const days = Math.ceil(
    difference / (1000 * 60 * 60 * 24)
  );

  if (days < 0) {
    return `Expired ${Math.abs(days)} days ago`;
  }

  if (days === 0) {
    return "Expires today";
  }

  if (days === 1) {
    return "Expires tomorrow";
  }

  return `Expires in ${days} days`;
}

function getExpiryStatus(expiryDate: string) {
  const [day, month, year] = expiryDate.split("/").map(Number);

  const today = new Date();
  const expiry = new Date(year, month - 1, day);

  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);

  const difference = expiry.getTime() - today.getTime();
  const days = Math.ceil(
    difference / (1000 * 60 * 60 * 24)
  );

  if (days < 0) {
    return {
      label: "Expired",
      color: "#D32F2F",
      backgroundColor: "#FFECEC",
    };
  }

  if (days <= 30) {
    return {
      label: "Expiring Soon",
      color: "#D97706",
      backgroundColor: "#FFF4E5",
    };
  }

  return {
    label: "Active",
    color: "#15803D",
    backgroundColor: "#EAF7EE",
  };
}

export default function HomeScreen() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [filter, setFilter] = useState<
    "all" | "soon" | "expired"
  >("all");

  useFocusEffect(
    useCallback(() => {
      const loadReminders = async () => {
        try {
          const data = await getReminders();

          const sortedReminders = [...data].sort((a, b) => {
            const [dayA, monthA, yearA] = a.expiryDate.split("/").map(Number);
            const [dayB, monthB, yearB] = b.expiryDate.split("/").map(Number);

            const dateA = new Date(yearA, monthA - 1, dayA);
            const dateB = new Date(yearB, monthB - 1, dayB);

            return dateA.getTime() - dateB.getTime();
          });

          setReminders(sortedReminders);
        } catch (error) {
          console.error("Failed to load reminders", error);
        }
      };

      void loadReminders();
    }, [])
  );

  const filteredReminders = reminders.filter((reminder) => {
  const [day, month, year] =
    reminder.expiryDate.split("/").map(Number);

  const today = new Date();
  const expiry = new Date(year, month - 1, day);

  today.setHours(0, 0, 0, 0);
  expiry.setHours(0, 0, 0, 0);

  const days = Math.ceil(
    (expiry.getTime() - today.getTime()) /
      (1000 * 60 * 60 * 24)
  );

  if (filter === "soon") {
    return days >= 0 && days <= 30;
  }

  if (filter === "expired") {
    return days < 0;
  }

  return true;
  });

  const today = new Date();

  const getDaysUntilExpiry = (expiryDate: string) => {
    const [day, month, year] = expiryDate.split("/").map(Number);

    const expiry = new Date(year, month - 1, day);
    const difference = expiry.getTime() - today.getTime();

    return Math.ceil(difference / (1000 * 60 * 60 * 24));
  };

  const expiredCount = reminders.filter(
    (reminder) => getDaysUntilExpiry(reminder.expiryDate) < 0
  ).length;

  const expiringSoonCount = reminders.filter((reminder) => {
    const days = getDaysUntilExpiry(reminder.expiryDate);
    return days >= 0 && days <= 30;
  }).length;

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>{getGreeting()} 👋</Text>
          <Text style={styles.title}>ExpiryBox</Text>
        </View>

        <Pressable
          style={styles.profile}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          onPress={() => router.push("/explore")}
        >
          <Text style={styles.profileText}>⚙</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Your Expiry Overview</Text>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{reminders.length}</Text>
          <Text style={styles.statLabel}>Total</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{expiringSoonCount}</Text>
          <Text style={styles.statLabel}>Expiring Soon</Text>
        </View>

        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{expiredCount}</Text>
          <Text style={styles.statLabel}>Expired</Text>
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Upcoming</Text>
        <Pressable onPress={() => router.push("/all-reminders")}>
          <Text style={styles.viewAll}>View all</Text>
        </Pressable>
      </View>

      <View style={styles.filterRow}>
        <Pressable
          style={[
            styles.filterButton,
            filter === "all" && styles.activeFilter,
          ]}
          onPress={() => setFilter("all")}
        >
          <Text
            style={[
              styles.filterText,
              filter === "all" && styles.activeFilterText,
            ]}
          >
            All
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.filterButton,
            filter === "soon" && styles.activeFilter,
          ]}
          onPress={() => setFilter("soon")}
        >
          <Text
            style={[
              styles.filterText,
              filter === "soon" && styles.activeFilterText,
            ]}
          >
            Expiring Soon
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.filterButton,
            filter === "expired" && styles.activeFilter,
          ]}
          onPress={() => setFilter("expired")}
        >
          <Text
            style={[
              styles.filterText,
              filter === "expired" && styles.activeFilterText,
            ]}
          >
            Expired
          </Text>
        </Pressable>
      </View>

      {filteredReminders.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>
            {filter === "all"
              ? "📅"
              : filter === "soon"
              ? "🔔"
              : "✅"}
          </Text>

          <Text style={styles.emptyTitle}>
            {filter === "all"
              ? "Nothing to remember yet"
              : filter === "soon"
              ? "No reminders found"
              : "No expired reminders"}
          </Text>

          <Text style={styles.emptyText}>
            {filter === "all"
              ? "Add your first expiry reminder to get started."
              : filter === "soon"
              ? "There are no reminders expiring within the next 30 days."
              : "You're all caught up!"}
          </Text>

          {filter === "all" && (
            <Pressable
              style={styles.addButton}
              onPress={() => router.push("/add-reminder")}
            >
              <Text style={styles.addButtonText}>
                + Add Reminder
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        filteredReminders.map((reminder) => (
          <ExpiryCard
            key={reminder.id}
            id={reminder.id}
            icon={getCategoryIcon(reminder.category)}
            name={reminder.name}
            date={getExpiryText(reminder.expiryDate)}
            category={reminder.category}
            status={getExpiryStatus(reminder.expiryDate)}
            hasNotification={
              reminder.alerts
                ? reminder.alerts.some((alert) => alert.enabled)
                : !!reminder.notificationId
            }
          />
        ))
      )}

      {reminders.length > 0 && (
        <Pressable
          style={styles.addButton}
          onPress={() => router.push("/add-reminder")}
        >
          <Text style={styles.addButtonText}>+ Add Reminder</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function ExpiryCard({
  id,
  icon,
  name,
  date,
  category,
  status,
  hasNotification,
}: {
  id: string;
  icon: string;
  name: string;
  date: string;
  category: string;
  status: {
    label: string;
    color: string;
    backgroundColor: string;
  };
  hasNotification: boolean;
}) {
  return (
    <Pressable
      style={styles.card}
      onPress={() =>
        router.push({
          pathname: "/reminder/[id]",
          params: { id },
        })
      }
    >
      <View style={styles.iconContainer}>
        <Text style={styles.icon}>{icon}</Text>
      </View>

      <View style={styles.cardContent}>
        <Text style={styles.cardName}>{name}</Text>
        <View style={styles.categoryRow}>
          <Text style={styles.category}>{category}</Text>

          {hasNotification && (
            <Text style={styles.notificationIcon}>🔔</Text>
          )}
        </View>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: status.backgroundColor },
          ]}
        >
          <Text
            style={[
              styles.statusText,
              { color: status.color },
            ]}
          >
            {status.label}
          </Text>
        </View>

        <Text
          style={[
            styles.expiry,
            { color: status.color },
          ]}
        >
          {date}
        </Text>
      </View>

      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F8FA",
    paddingHorizontal: 20,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 60,
    paddingBottom: 30,
  },

  greeting: {
    fontSize: 15,
    color: "#777",
    marginBottom: 4,
  },

  title: {
    fontSize: 30,
    fontWeight: "700",
    color: "#111",
  },

  profile: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#111",
    alignItems: "center",
    justifyContent: "center",
  },

  profileText: {
    color: "#FFF",
    fontSize: 18,
    fontWeight: "600",
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#111",
    marginBottom: 15,
  },

  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 30,
  },

  statCard: {
    flex: 1,
    backgroundColor: "#FFF",
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#E9E9E9",
    alignItems: "center",
  },

  statNumber: {
    fontSize: 26,
    fontWeight: "700",
    color: "#111",
  },

  statLabel: {
    fontSize: 12,
    color: "#777",
    marginTop: 5,
    textAlign: "center",
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },

  viewAll: {
    fontSize: 14,
    color: "#555",
  },

  card: {
    backgroundColor: "#FFF",
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E9E9E9",
  },

  iconContainer: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: "#F1F2F4",
    alignItems: "center",
    justifyContent: "center",
  },

  icon: {
    fontSize: 24,
  },

  cardContent: {
    flex: 1,
    marginLeft: 14,
  },

  cardName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111",
  },

  category: {
    fontSize: 13,
    color: "#888",
    marginTop: 3,
  },

  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  notificationIcon: {
    fontSize: 13,
    marginLeft: 5,
  },

  expiry: {
    fontSize: 13,
    color: "#D35400",
    marginTop: 5,
    fontWeight: "500",
  },

  arrow: {
    fontSize: 28,
    color: "#AAA",
  },

  addButton: {
    backgroundColor: "#111",
    borderRadius: 16,
    paddingVertical: 17,
    paddingHorizontal: 20,
    alignItems: "center",
    marginTop: 10,
    marginBottom: 40,
  },

  addButtonText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },

  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
    marginTop: 5,
  },

  statusText: {
    fontSize: 11,
    fontWeight: "600",
  },

  filterRow: {
    flexDirection: "row",
    marginBottom: 16,
    gap: 8,
  },

  filterButton: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#EEEEEE",
  },

  activeFilter: {
    backgroundColor: "#111111",
  },

  filterText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#555555",
  },

  activeFilterText: {
    color: "#FFFFFF",
  },

  emptyState: {
  backgroundColor: "#F8F8F8",
  borderRadius: 16,
  padding: 28,
  alignItems: "center",
  marginTop: 10,
},

emptyIcon: {
  fontSize: 42,
  marginBottom: 12,
},

emptyTitle: {
  fontSize: 18,
  fontWeight: "700",
  color: "#111111",
  marginBottom: 8,
},

emptyText: {
  fontSize: 14,
  color: "#666666",
  textAlign: "center",
  lineHeight: 21,
  marginBottom: 18,
},

emptyButton: {
  backgroundColor: "#111111",
  paddingHorizontal: 20,
  paddingVertical: 12,
  borderRadius: 10,
},

emptyButtonText: {
  color: "#FFFFFF",
  fontSize: 14,
  fontWeight: "600",
},
});