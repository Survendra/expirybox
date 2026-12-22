
import { useCallback, useMemo, useState } from "react";
import {
  StyleSheet,
} from "react-native";
import { router, useFocusEffect } from "expo-router";

import { getReminders, type Reminder } from "@/storage/reminders";
import { useAppPreferences } from "@/components/app-preferences-provider";
import {
  AppPressable as Pressable,
  AppScrollView as ScrollView,
  AppLoadingText,
  AppText as Text,
  AppView as View,
} from "@/components/app-primitives";

const COLORS = {
  background: "#F7F8FA",
  white: "#FFFFFF",
  text: "#171717",
  muted: "#777777",
  border: "#E9E9E9",
  expired: "#D32F2F",
  soon: "#D97706",
  active: "#15803D",
};
const EMPTY_STATUS_COLORS: string[] = [];

function parseExpiryDate(value: string): Date | null {
  const [day, month, year] = value.split("/").map(Number);

  if (!day || !month || !year) return null;

  const date = new Date(year, month - 1, day);

  if (
    date.getDate() !== day ||
    date.getMonth() !== month - 1 ||
    date.getFullYear() !== year
  ) {
    return null;
  }

  date.setHours(0, 0, 0, 0);
  return date;
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getExpiryStatus(
  expiryDate: Date,
  todayTime: number
) {
  const days = Math.round(
    (expiryDate.getTime() - todayTime) /
      (1000 * 60 * 60 * 24)
  );

  if (days < 0) {
    return {
      label: "Expired",
      color: COLORS.expired,
      backgroundColor: "#FFECEC",
    };
  }

  if (days <= 30) {
    return {
      label: "Expiring Soon",
      color: COLORS.soon,
      backgroundColor: "#FFF4E5",
    };
  }

  return {
    label: "Active",
    color: COLORS.active,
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

type ReminderCalendarEntry = {
  reminder: Reminder;
  status: ReturnType<typeof getExpiryStatus>;
};

type ReminderCalendarGroup = {
  entries: ReminderCalendarEntry[];
  colors: string[];
};

export default function CalendarScreen() {
  const { preferences } = useAppPreferences();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    return date;
  });

  const [visibleMonth, setVisibleMonth] = useState(() => {
    const date = new Date();
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadReminders = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (isActive()) {
        setLoading(true);
        setLoadError(false);
      }

      try {
        const data = await getReminders();

        if (isActive()) setReminders(data);
      } catch {
        console.error("Failed to load calendar reminders.");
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
  const todayKey = dateKey(today);

  const remindersByDate = useMemo(() => {
    const grouped: Record<string, ReminderCalendarGroup> = {};

    for (const reminder of reminders) {
      const expiry = parseExpiryDate(reminder.expiryDate);
      if (!expiry) continue;

      const key = dateKey(expiry);
      const status = getExpiryStatus(expiry, todayTime);

      if (!grouped[key]) {
        grouped[key] = { entries: [], colors: [] };
      }

      grouped[key].entries.push({ reminder, status });
      if (!grouped[key].colors.includes(status.color)) {
        grouped[key].colors.push(status.color);
      }
    }

    return grouped;
  }, [reminders, todayTime]);

  const selectedDateKey = dateKey(selectedDate);
  const selectedEntries = remindersByDate[selectedDateKey]?.entries ?? [];

  const calendarDays = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const startingDay = firstDay.getDay();

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(
        year,
        month,
        index - startingDay + 1
      );

      date.setHours(0, 0, 0, 0);

      return {
        date,
        currentMonth: date.getMonth() === month,
        key: dateKey(date),
      };
    });
  }, [visibleMonth]);

  const changeMonth = (amount: number) => {
    const nextMonth = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth() + amount,
      1
    );

    setVisibleMonth(nextMonth);

    setSelectedDate(nextMonth);
  };

  const goToToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    setVisibleMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );

    setSelectedDate(today);
  };

  const canAddReminder = selectedDate >= today;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.subtitle}>Manage your important dates</Text>
          <Text style={styles.heading}>Calendar</Text>
        </View>

        <Pressable
          style={styles.todayButton}
          onPress={goToToday}
          accessibilityLabel="Go to today"
        >
          <Text style={styles.todayButtonText}>Today</Text>
        </Pressable>
      </View>

      <View style={styles.calendarCard}>
        <View style={styles.monthHeader}>
          <Pressable
            style={styles.monthArrow}
            onPress={() => changeMonth(-1)}
            accessibilityLabel="Previous month"
          >
            <Text style={styles.arrowText} accessible={false}>‹</Text>
          </Pressable>

          <Text style={styles.monthTitle}>
            {visibleMonth.toLocaleDateString(
              preferences.language === "hi" ? "hi-IN" : "en-IN",
              {
              month: "long",
              year: "numeric",
              }
            )}
          </Text>

          <Pressable
            style={styles.monthArrow}
            onPress={() => changeMonth(1)}
            accessibilityLabel="Next month"
          >
            <Text style={styles.arrowText} accessible={false}>›</Text>
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
            (day) => (
              <Text key={day} style={styles.weekDay}>
                {day}
              </Text>
            )
          )}
        </View>

        <View style={styles.calendarGrid}>
          {calendarDays.map(({ date, currentMonth, key }) => {
            const dayGroup = remindersByDate[key];
            const selected = key === selectedDateKey;
            const isToday = key === todayKey;
            const uniqueColors = dayGroup?.colors ?? EMPTY_STATUS_COLORS;

            return (
              <Pressable
                key={key}
                style={[
                  styles.dayCell,
                  !currentMonth && styles.outsideMonth,
                  selected && styles.selectedDay,
                  isToday && !selected && styles.todayDay,
                ]}
                onPress={() => {
                  setSelectedDate(date);

                  if (!currentMonth) {
                    setVisibleMonth(
                      new Date(
                        date.getFullYear(),
                        date.getMonth(),
                        1
                      )
                    );
                  }
                }}
                accessibilityLabel={date.toLocaleDateString(
                  preferences.language === "hi" ? "hi-IN" : "en-IN",
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }
                )}
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.dayText,
                    !currentMonth && styles.outsideMonthText,
                    selected && styles.selectedDayText,
                  ]}
                >
                  {date.getDate()}
                </Text>

                <View style={styles.dotsRow}>
                  {uniqueColors.map((color, index) => (
                    <View
                      key={`${key}-${index}`}
                      style={[
                        styles.dot,
                        { backgroundColor: selected ? "#FFFFFF" : color },
                      ]}
                    />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.legend}>
          <Legend color={COLORS.expired} label="Expired" />
          <Legend color={COLORS.soon} label="Expiring Soon" />
          <Legend color={COLORS.active} label="Active" />
        </View>
      </View>

      <View style={styles.selectedHeader}>
        <View>
          <Text style={styles.sectionTitle}>
            Selected Date
          </Text>
          <Text style={styles.selectedDateText}>
            {selectedDate.toLocaleDateString(
              preferences.language === "hi" ? "hi-IN" : "en-IN",
              {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
              }
            )}
          </Text>
        </View>

        <View style={styles.countBadge}>
          <Text style={styles.countText}>
            {selectedEntries.length}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.emptyCard}>
          <AppLoadingText style={styles.emptyText}>
            Loading reminders...
          </AppLoadingText>
        </View>
      ) : loadError ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon} accessible={false}>⚠️</Text>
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
            <Text style={styles.addButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : selectedEntries.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon} accessible={false}>📅</Text>
          <Text style={styles.emptyTitle}>
            {reminders.length === 0
              ? "No reminders yet"
              : "No expiry reminders"}
          </Text>
          <Text style={styles.emptyText}>
            {reminders.length === 0
              ? "Add your first expiry reminder to get started."
              : "There are no reminders expiring on this date."}
          </Text>
          {reminders.length === 0 && (
            <Pressable
              style={styles.addButton}
              onPress={() => router.push("/add-reminder")}
            >
              <Text style={styles.addButtonText}>+ Add Reminder</Text>
            </Pressable>
          )}
        </View>
      ) : (
        selectedEntries.map(({ reminder, status }) => {
          return (
            <Pressable
              key={reminder.id}
              style={styles.reminderCard}
              onPress={() =>
                router.push({
                  pathname: "/reminder/[id]",
                  params: { id: reminder.id },
                })
              }
            >
              <View style={styles.categoryIcon}>
                <Text style={styles.categoryEmoji} accessible={false}>
                  {getCategoryIcon(reminder.category)}
                </Text>
              </View>

              <View style={styles.reminderContent}>
                <Text style={styles.reminderName} translate={false}>
                  {reminder.name}
                </Text>

                <Text style={styles.reminderCategory}>
                  {reminder.category}
                </Text>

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
              </View>

              <Text style={styles.cardArrow} accessible={false}>›</Text>
            </Pressable>
          );
        })
      )}

      {canAddReminder && reminders.length > 0 && (
        <Pressable
          style={styles.addButton}
          onPress={() =>
            router.push({
              pathname: "/add-reminder",
              params: { expiryDate: dateKey(selectedDate) },
            })
          }
        >
          <Text style={styles.addButtonText}>
            + Add Reminder
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Legend({
  color,
  label,
}: {
  color: string;
  label: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 20,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 25,
  },
  subtitle: {
    color: COLORS.muted,
    fontSize: 13,
    marginBottom: 5,
  },
  heading: {
    fontSize: 30,
    fontWeight: "800",
    color: COLORS.text,
  },
  todayButton: {
    backgroundColor: COLORS.text,
    paddingHorizontal: 17,
    paddingVertical: 10,
    borderRadius: 12,
  },
  todayButtonText: {
    color: COLORS.white,
    fontWeight: "700",
  },
  calendarCard: {
    backgroundColor: COLORS.white,
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  monthTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.text,
  },
  monthArrow: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F1F2F4",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowText: {
    fontSize: 27,
    color: COLORS.text,
    lineHeight: 30,
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 10,
  },
  weekDay: {
    width: `${100 / 7}%`,
    textAlign: "center",
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCell: {
    width: `${100 / 7}%`,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
  outsideMonth: {
    opacity: 0.3,
  },
  selectedDay: {
    backgroundColor: COLORS.text,
  },
  todayDay: {
    borderWidth: 1,
    borderColor: COLORS.text,
  },
  dayText: {
    fontSize: 14,
    color: COLORS.text,
    fontWeight: "500",
  },
  outsideMonthText: {
    color: COLORS.muted,
  },
  selectedDayText: {
    color: COLORS.white,
    fontWeight: "700",
  },
  dotsRow: {
    flexDirection: "row",
    gap: 3,
    height: 7,
    alignItems: "center",
    marginTop: 3,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  legend: {
    flexDirection: "row",
    justifyContent: "space-around",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 18,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
    color: COLORS.muted,
  },
  selectedHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 28,
    marginBottom: 15,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: COLORS.text,
  },
  selectedDateText: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 4,
  },
  countBadge: {
    minWidth: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E9E9E9",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  countText: {
    fontWeight: "700",
    color: COLORS.text,
  },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 30,
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyIcon: {
    fontSize: 35,
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.muted,
    textAlign: "center",
    lineHeight: 20,
  },
  reminderCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#F1F2F4",
    alignItems: "center",
    justifyContent: "center",
  },
  categoryEmoji: {
    fontSize: 23,
  },
  reminderContent: {
    flex: 1,
    marginLeft: 13,
  },
  reminderName: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.text,
  },
  reminderCategory: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 3,
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginTop: 7,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "700",
  },
  cardArrow: {
    fontSize: 27,
    color: "#AAAAAA",
  },
  addButton: {
    backgroundColor: COLORS.text,
    borderRadius: 15,
    paddingVertical: 16,
    paddingHorizontal: 24,
    minWidth: 160,
    alignItems: "center",
    marginTop: 20,
  },
  addButtonText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
  },
});
