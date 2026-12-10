import type { Reminder } from "./reminders";

export type ReminderFilter = "active" | "soon" | "expired";

function getDaysUntilExpiry(expiryDate: string, today: Date): number {
  const [day, month, year] = expiryDate.split("/").map(Number);
  const expiry = new Date(year, month - 1, day);
  expiry.setHours(0, 0, 0, 0);

  return Math.round(
    (expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
}

export function getReminderExpiryDays(
  expiryDate: string,
  referenceDate: Date = new Date()
): number {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  return getDaysUntilExpiry(expiryDate, today);
}

export function getMostRelevantReminderFilter(
  reminders: Pick<Reminder, "expiryDate">[],
  referenceDate: Date = new Date()
): ReminderFilter {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  if (
    reminders.some(
      (reminder) => getDaysUntilExpiry(reminder.expiryDate, today) > 30
    )
  ) {
    return "active";
  }

  if (
    reminders.some((reminder) => {
      const days = getDaysUntilExpiry(reminder.expiryDate, today);
      return days >= 0 && days <= 30;
    })
  ) {
    return "soon";
  }

  if (
    reminders.some(
      (reminder) => getDaysUntilExpiry(reminder.expiryDate, today) < 0
    )
  ) {
    return "expired";
  }

  return "active";
}
