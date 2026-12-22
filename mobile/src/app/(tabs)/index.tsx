import {
  FlatList,
  StyleSheet,
  type ListRenderItemInfo,
} from "react-native";
import { useState, useCallback, useMemo, useRef } from "react";
import { getReminders, Reminder } from "@/storage/reminders";
import { useFocusEffect, router } from "expo-router";
import {
  AppPressable as Pressable,
  AppLoadingText,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";
import {
  getMostRelevantReminderFilter,
  getReminderExpiryDays,
} from "@/storage/reminder-filter";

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

function getExpiryText(days: number) {
  if (days < 0) {
    const daysAgo = Math.abs(days);
    return daysAgo === 1
      ? "Expired 1 day ago"
      : `Expired ${daysAgo} days ago`;
  }

  if (days === 0) {
    return "Expires today";
  }

  if (days === 1) {
    return "Expires tomorrow";
  }

  return `Expires in ${days} days`;
}

function getExpiryStatus(days: number) {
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

type ReminderWithExpiryDays = {
  reminder: Reminder;
  days: number;
};

export default function HomeScreen() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<
    "active" | "soon" | "expired"
  >("active");
  const hasInitializedFilter = useRef(false);

  const loadReminders = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (isActive()) {
        setLoading(true);
        setLoadError(false);
      }

      try {
        const data = await getReminders();

        if (!isActive()) return;

        const sortedReminders = [...data].sort((a, b) => {
          const [dayA, monthA, yearA] = a.expiryDate.split("/").map(Number);
          const [dayB, monthB, yearB] = b.expiryDate.split("/").map(Number);
          const dateA = new Date(yearA, monthA - 1, dayA);
          const dateB = new Date(yearB, monthB - 1, dayB);

          return dateA.getTime() - dateB.getTime();
        });

        setReminders(sortedReminders);
        if (!hasInitializedFilter.current && sortedReminders.length > 0) {
          setFilter(getMostRelevantReminderFilter(sortedReminders));
          hasInitializedFilter.current = true;
        }
      } catch {
        console.error("Failed to load reminders.");
        if (isActive()) setLoadError(true);
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    []
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadReminders(() => active);

      return () => {
        active = false;
      };
    }, [loadReminders])
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayTime = today.getTime();
  const remindersWithExpiryDays = useMemo(
    () =>
      reminders.map((reminder) => ({
        reminder,
        days: getReminderExpiryDays(
          reminder.expiryDate,
          new Date(todayTime)
        ),
      })),
    [reminders, todayTime]
  );
  const filteredReminders = useMemo(
    () =>
      remindersWithExpiryDays.filter(({ days }) => {
        if (filter === "active") return days > 30;
        if (filter === "soon") return days >= 0 && days <= 30;
        return days < 0;
      }),
    [filter, remindersWithExpiryDays]
  );
  const { expiredCount, expiringSoonCount } = useMemo(() => {
    let expired = 0;
    let expiringSoon = 0;

    for (const { days } of remindersWithExpiryDays) {
      if (days < 0) expired += 1;
      else if (days <= 30) expiringSoon += 1;
    }

    return {
      expiredCount: expired,
      expiringSoonCount: expiringSoon,
    };
  }, [remindersWithExpiryDays]);
  const listData = loading || loadError ? [] : filteredReminders;
  const renderReminder = useCallback(
    ({ item }: ListRenderItemInfo<ReminderWithExpiryDays>) => {
      const { reminder, days } = item;

      return (
        <ExpiryCard
          id={reminder.id}
          icon={getCategoryIcon(reminder.category)}
          name={reminder.name}
          date={getExpiryText(days)}
          category={reminder.category}
          status={getExpiryStatus(days)}
          hasNotification={
            reminder.alerts
              ? reminder.alerts.some((alert) => alert.enabled)
              : !!reminder.notificationId
          }
        />
      );
    },
    []
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={listData}
        style={styles.container}
        contentContainerStyle={styles.content}
        keyExtractor={(item) => item.reminder.id}
        renderItem={renderReminder}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <View>
                <Text style={styles.greeting}>{getGreeting()} 👋</Text>
                <Text style={styles.title}>Overview</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>At a glance</Text>

            <View style={styles.statsRow}>
              <Pressable
                style={styles.statCard}
                onPress={() =>
                  router.push({
                    pathname: "/all-reminders",
                    params: { filter: "all" },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="View all reminders"
              >
                <Text style={styles.statNumber}>{reminders.length}</Text>
                <Text style={styles.statLabel}>Total</Text>
              </Pressable>

              <Pressable
                style={styles.statCard}
                onPress={() =>
                  router.push({
                    pathname: "/all-reminders",
                    params: { filter: "soon" },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="View expiring soon reminders"
              >
                <Text style={styles.statNumber}>{expiringSoonCount}</Text>
                <Text style={styles.statLabel}>Expiring Soon</Text>
              </Pressable>

              <Pressable
                style={styles.statCard}
                onPress={() =>
                  router.push({
                    pathname: "/all-reminders",
                    params: { filter: "expired" },
                  })
                }
                accessibilityRole="button"
                accessibilityLabel="View expired reminders"
              >
                <Text style={styles.statNumber}>{expiredCount}</Text>
                <Text style={styles.statLabel}>Expired</Text>
              </Pressable>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your Reminders</Text>
              <Pressable onPress={() => router.push("/all-reminders")}>
                <Text style={styles.viewAll}>View all</Text>
              </Pressable>
            </View>

            <View style={styles.filterRow}>
              <Pressable
                style={[
                  styles.filterButton,
                  filter === "active" && styles.activeFilter,
                ]}
                onPress={() => {
                  hasInitializedFilter.current = true;
                  setFilter("active");
                }}
                accessibilityState={{ selected: filter === "active" }}
              >
                <Text
                  style={[
                    styles.filterText,
                    filter === "active" && styles.activeFilterText,
                  ]}
                >
                  Active
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.filterButton,
                  filter === "soon" && styles.activeFilter,
                ]}
                onPress={() => {
                  hasInitializedFilter.current = true;
                  setFilter("soon");
                }}
                accessibilityState={{ selected: filter === "soon" }}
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
                onPress={() => {
                  hasInitializedFilter.current = true;
                  setFilter("expired");
                }}
                accessibilityState={{ selected: filter === "expired" }}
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
          </>
        }
        ListEmptyComponent={loading ? (
          <View style={styles.emptyState}>
            <AppLoadingText style={styles.emptyText}>
              Loading reminders...
            </AppLoadingText>
          </View>
        ) : loadError ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon} accessible={false}>⚠️</Text>
            <Text style={styles.emptyTitle}>
              Unable to load reminders
            </Text>
            <Text style={styles.emptyText}>
              Check your storage and try again.
            </Text>
            <Pressable
              style={styles.retryButton}
              onPress={() => void loadReminders()}
            >
              <Text style={styles.retryButtonText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon} accessible={false}>
              {filter === "active"
                ? "📦"
                : filter === "soon"
                  ? "🔔"
                  : "✅"}
            </Text>

            <Text style={styles.emptyTitle}>
              {filter === "active"
                ? "No active reminders"
                : filter === "soon"
                  ? "No expiring reminders"
                  : "No expired reminders"}
            </Text>

            <Text style={styles.emptyText}>
              {filter === "active"
                ? reminders.length === 0
                  ? "Add your first expiry reminder to get started."
                  : "No active reminders match this filter. Check Expiring Soon or Expired."
                : filter === "soon"
                  ? "There are no reminders expiring within the next 30 days."
                  : "You're all caught up!"}
            </Text>
          </View>
        )}
        ListFooterComponent={
          filter !== "expired" ? (
            <Pressable
              style={styles.addButtonFooter}
              onPress={() => router.push("/add-reminder")}
            >
              <Text style={styles.addButtonText}>+ Add Reminder</Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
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
        <Text style={styles.icon} accessible={false}>{icon}</Text>
      </View>

      <View style={styles.cardContent}>
        <Text style={styles.cardName} translate={false}>{name}</Text>
        <View style={styles.categoryRow}>
          <Text style={styles.category}>{category}</Text>

          {hasNotification && (
            <Text style={styles.notificationIcon} accessible={false}>🔔</Text>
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

      <Text style={styles.arrow} accessible={false}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F7F8FA",
  },

  container: {
    flex: 1,
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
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

  addButtonText: {
    color: "#FFF",
    fontSize: 16,
    fontWeight: "600",
  },

  addButtonFooter: {
    marginTop: 16,
    marginBottom: 20,
    backgroundColor: "#111",
    borderRadius: 16,
    paddingVertical: 17,
    alignItems: "center",
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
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
},
retryButton: {
  marginTop: 16,
  backgroundColor: "#111111",
  borderRadius: 12,
  paddingHorizontal: 20,
  paddingVertical: 11,
},

retryButtonText: {
  color: "#FFFFFF",
  fontSize: 14,
  fontWeight: "600",
},
});