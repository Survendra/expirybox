import {
  StyleSheet,
} from "react-native";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useState } from "react";

import {
  getReminders,
  type Reminder,
} from "@/storage/reminders";
import {
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppText as Text,
  AppTextInput as TextInput,
  AppView as View,
} from "@/components/app-primitives";

function getExpiryText(expiryDate: string) {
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

type ReminderListFilter = "all" | "soon" | "expired";

function getInitialFilter(value?: string): ReminderListFilter {
  return value === "soon" || value === "expired" ? value : "all";
}

export default function AllRemindersScreen() {
  const { filter: initialFilter } = useLocalSearchParams<{
    filter?: string;
  }>();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [filterState, setFilterState] = useState(() => ({
    source: initialFilter,
    value: getInitialFilter(initialFilter),
  }));
  const filter =
    filterState.source === initialFilter
      ? filterState.value
      : getInitialFilter(initialFilter);

  const updateFilter = (value: ReminderListFilter) => {
    setFilterState({ source: initialFilter, value });
  };

  const loadReminders = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (isActive()) {
        setLoading(true);
        setLoadError(false);
      }

      try {
        const data = await getReminders();

        if (!isActive()) return;

        const sorted = [...data].sort((a, b) => {
          const [dayA, monthA, yearA] =
            a.expiryDate.split("/").map(Number);

          const [dayB, monthB, yearB] =
            b.expiryDate.split("/").map(Number);

          const dateA = new Date(yearA, monthA - 1, dayA);
          const dateB = new Date(yearB, monthB - 1, dayB);

          return dateA.getTime() - dateB.getTime();
        });

        setReminders(sorted);
      } catch (error) {
        console.error("Failed to load reminders:", error);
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

  const filteredReminders = reminders.filter((reminder) => {
  const searchTerm = search.trim().toLowerCase();

  const matchesSearch =
    reminder.name.toLowerCase().includes(searchTerm) ||
    reminder.category.toLowerCase().includes(searchTerm);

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

  const matchesFilter =
    filter === "all" ||
    (filter === "soon" && days >= 0 && days <= 30) ||
    (filter === "expired" && days < 0);

  return matchesSearch && matchesFilter;
});

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <Pressable
          onPress={() => router.replace("/")}
          style={styles.backButton}
        >
          <Text style={styles.backText}>‹</Text>
        </Pressable>

        <View>
          <Text style={styles.title}>All Reminders</Text>
          <Text style={styles.subtitle}>
            {reminders.length} reminder
            {reminders.length !== 1 ? "s" : ""}
          </Text>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search reminders..."
          placeholderTextColor="#999999"
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <View style={styles.filterRow}>
        <Pressable
          style={[
            styles.filterButton,
            filter === "all" && styles.activeFilter,
          ]}
          onPress={() => updateFilter("all")}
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
          onPress={() => updateFilter("soon")}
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
          onPress={() => updateFilter("expired")}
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

      {loading ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            Loading reminders...
          </Text>
        </View>
      ) : loadError ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>
            Unable to load reminders
          </Text>

          <Text style={styles.emptyText}>
            Check your storage and try again.
          </Text>

          <Pressable
            style={styles.addButton}
            onPress={() => void loadReminders()}
          >
            <Text style={styles.addButtonText}>
              Retry
            </Text>
          </Pressable>
        </View>
      ) : filteredReminders.length === 0 ? (
        <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>
                {reminders.length === 0 ? "📅" : "🔍"}
            </Text>

            <Text style={styles.emptyTitle}>
                {reminders.length === 0
                ? "No reminders yet"
                : "No reminders found"}
            </Text>

            <Text style={styles.emptyText}>
                {reminders.length === 0
                ? "Add your first expiry reminder to get started."
                : "Try a different search or filter."}
            </Text>

            {reminders.length === 0 && (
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
        filteredReminders.map((reminder) => {
          const status = getExpiryStatus(
            reminder.expiryDate
          );

          return (
            <Pressable
              key={reminder.id}
              style={styles.card}
              onPress={() =>
                router.push({
                  pathname: "/reminder/[id]",
                  params: { id: reminder.id },
                })
              }
            >
              <View style={styles.iconContainer}>
                <Text style={styles.icon}>
                  {getCategoryIcon(reminder.category)}
                </Text>
              </View>

              <View style={styles.info}>
                <Text style={styles.name} translate={false}>
                  {reminder.name}
                </Text>

                <View style={styles.categoryRow}>
                  <Text style={styles.category}>
                    {reminder.category}
                  </Text>

                  {(reminder.alerts
                    ? reminder.alerts.some((alert) => alert.enabled)
                    : !!reminder.notificationId) && (
                    <Text style={styles.notificationIcon}>🔔</Text>
                  )}
                </View>

                <Text
                  style={[
                    styles.expiry,
                    { color: status.color },
                  ]}
                >
                  {getExpiryText(reminder.expiryDate)}
                </Text>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor:
                      status.backgroundColor,
                  },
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
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F8FA",
  },

  content: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 28,
  },

  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#111111",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },

  backText: {
    color: "#FFFFFF",
    fontSize: 28,
    lineHeight: 30,
  },

  title: {
    fontSize: 25,
    fontWeight: "700",
    color: "#111111",
  },

  subtitle: {
    marginTop: 3,
    fontSize: 13,
    color: "#777777",
  },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
  },

  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#F2F3F5",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },

  icon: {
    fontSize: 24,
  },

  info: {
    flex: 1,
  },

  name: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111111",
  },

  category: {
    fontSize: 12,
    color: "#777777",
    marginTop: 3,
  },

  expiry: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 6,
  },

  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },

  statusText: {
    fontSize: 10,
    fontWeight: "600",
  },

  emptyState: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 30,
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

  addButton: {
    backgroundColor: "#111111",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },

  addButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },

  searchContainer: {
  backgroundColor: "#FFFFFF",
  borderRadius: 12,
  marginBottom: 12,
},

searchInput: {
  paddingHorizontal: 16,
  paddingVertical: 13,
  fontSize: 14,
  color: "#111111",
},

filterRow: {
  flexDirection: "row",
  marginBottom: 20,
  gap: 8,
  justifyContent: "space-between",

},

filterButton: {
  flex: 1,
  alignItems: "center",
  paddingHorizontal: 6,
  paddingVertical: 10,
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

categoryRow: {
  flexDirection: "row",
  alignItems: "center",
},

notificationIcon: {
  fontSize: 13,
  marginLeft: 6,
},
});