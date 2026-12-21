import type { Reminder } from "./reminders";

export type ReminderFilter = "active" | "soon" | "expired";

function getDaysUntilExpiry(expiryDate: string, todayUtcTimestamp: number): number {
  const [day, month, year] = expiryDate.split("/").map(Number);
  const expiryUtcTimestamp = Date.UTC(year, month - 1, day);

  return Math.round(
    (expiryUtcTimestamp - todayUtcTimestamp) / (1000 * 60 * 60 * 24)
  );
}

function getTodayUtcTimestamp(referenceDate: Date): number {
  return Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
}

export function getReminderExpiryDays(
  expiryDate: string,
  referenceDate: Date = new Date()
): number {
  return getDaysUntilExpiry(expiryDate, getTodayUtcTimestamp(referenceDate));
}

export function getMostRelevantReminderFilter(
  reminders: Pick<Reminder, "expiryDate">[],
  referenceDate: Date = new Date()
): ReminderFilter {
  const todayUtcTimestamp = getTodayUtcTimestamp(referenceDate);

  if (
    reminders.some(
      (reminder) => getDaysUntilExpiry(reminder.expiryDate, todayUtcTimestamp) > 30
    )
  ) {
    return "active";
  }

  if (
    reminders.some((reminder) => {
      const days = getDaysUntilExpiry(reminder.expiryDate, todayUtcTimestamp);
      return days >= 0 && days <= 30;
    })
  ) {
    return "soon";
  }

  if (
    reminders.some(
      (reminder) => getDaysUntilExpiry(reminder.expiryDate, todayUtcTimestamp) < 0
    )
  ) {
    return "expired";
  }

  return "active";
}
