import type { Reminder, ReminderAlert } from "./reminders";

const EXPIRY_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const REMINDER_DATE_PATTERN =
  /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/;
const APP_NAME = "ExpiryBox";
const BACKUP_VERSION = 2;
export const MAX_BACKUP_JSON_LENGTH = 5 * 1024 * 1024;
const MAX_BACKUP_REMINDERS = 10_000;
const MAX_ALERTS_PER_REMINDER = 100;
const MAX_TOTAL_BACKUP_ALERTS = 20_000;
const MAX_REMINDER_ID_LENGTH = 256;
const MAX_REMINDER_NAME_LENGTH = 1_024;
const MAX_CATEGORY_LENGTH = 128;
const MAX_ALERT_ID_LENGTH = 256;
const MAX_NOTIFICATION_ID_LENGTH = 1_024;

export type BackupData = {
  app: string;
  version: number;
  exportedAt: string;
  reminders: Reminder[];
};

export type RestoreSummary = {
  imported: number;
  skipped: number;
  notificationsScheduled: number;
  notificationsUnavailable: number;
  notificationsSkippedPast: number;
  notificationCleanupFailed: number;
};

type MergeResult = {
  imported: Reminder[];
  skipped: number;
};

type RestoreDependencies = {
  requestPermission: () => Promise<boolean>;
  schedule: (
    name: string,
    date: Date,
    reminderId?: string,
    alertType?: ReminderAlert["type"]
  ) => Promise<string | null>;
  cancel: (notificationId: string) => Promise<void>;
  merge: (reminders: Reminder[]) => Promise<MergeResult>;
  now?: () => number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCalendarDay(value: string): number | undefined {
  const match = EXPIRY_DATE_PATTERN.exec(value);

  if (!match) {
    return undefined;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    year < 1000 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }

  return timestamp;
}

export function isAfterCalendarDay(date: Date, calendarDay: Date): boolean {
  const dateDay = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  );
  const comparisonDay = new Date(
    calendarDay.getFullYear(),
    calendarDay.getMonth(),
    calendarDay.getDate()
  );

  return dateDay > comparisonDay;
}

function isValidReminderAlerts(
  reminderId: string,
  value: unknown
): value is ReminderAlert[] {
  if (!Array.isArray(value)) {
    return false;
  }

  const ids = new Set<string>();

  for (const alert of value) {
    if (
      !isRecord(alert) ||
      typeof alert.id !== "string" ||
      !alert.id.trim() ||
      alert.reminderId !== reminderId ||
      (alert.type !== "preset" && alert.type !== "custom") ||
      typeof alert.scheduledDate !== "string" ||
      !parseStoredAlertDate(alert.scheduledDate) ||
      typeof alert.enabled !== "boolean" ||
      ids.has(alert.id)
    ) {
      return false;
    }

    if (
      alert.type === "preset" &&
      (typeof alert.offsetDays !== "number" ||
        !Number.isInteger(alert.offsetDays) ||
        alert.offsetDays <= 0)
    ) {
      return false;
    }

    if (
      alert.notificationId !== undefined &&
      (typeof alert.notificationId !== "string" ||
        !alert.notificationId.trim())
    ) {
      return false;
    }

    ids.add(alert.id);
  }

  return true;
}

export function parseReminderDateTime(value: string): Date | undefined {
  const match = REMINDER_DATE_PATTERN.exec(value);

  if (!match) {
    return undefined;
  }

  const [, dayText, monthText, yearText, hourText, minuteText] = match;
  const day = Number(dayText);
  const month = Number(monthText);
  const year = Number(yearText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const calendarDay = parseCalendarDay(
    `${dayText}/${monthText}/${yearText}`
  );

  if (
    calendarDay === undefined ||
    hour > 23 ||
    minute > 59
  ) {
    return undefined;
  }

  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

export function parseStoredAlertDate(value: string): Date | undefined {
  if (REMINDER_DATE_PATTERN.test(value)) {
    return parseReminderDateTime(value);
  }

  if (EXPIRY_DATE_PATTERN.test(value)) {
    return parseReminderDateTime(`${value} 09:00`);
  }

  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

export function isValidReminder(value: unknown): value is Reminder {
  if (!isRecord(value)) {
    return false;
  }

  if (
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.category !== "string" ||
    !value.category.trim() ||
    typeof value.expiryDate !== "string"
  ) {
    return false;
  }

  if (parseCalendarDay(value.expiryDate) === undefined) {
    return false;
  }

  if (value.reminderDate !== undefined) {
    if (
      typeof value.reminderDate !== "string" ||
      !parseReminderDateTime(value.reminderDate)
    ) {
      return false;
    }
  }

  if (
    value.alerts !== undefined &&
    !isValidReminderAlerts(value.id, value.alerts)
  ) {
    return false;
  }

  return (
    value.notificationId === undefined ||
    (typeof value.notificationId === "string" &&
      value.notificationId.trim().length > 0)
  );
}

export function parseStoredReminders(
  value: unknown
): { reminders: Reminder[]; migrated: boolean } {
  let storedReminders: unknown[];
  let migrated = false;

  if (Array.isArray(value)) {
    storedReminders = value;
  } else if (isRecord(value) && Array.isArray(value.reminders)) {
    storedReminders = value.reminders;
    migrated = true;
  } else {
    throw new Error(
      "Stored reminders data must be an array or contain a reminders array."
    );
  }

  // Migrate older date-only reminder dates to 9:00 AM.
  const normalizedReminders = storedReminders.map((item) => {
    if (!isRecord(item)) {
      return item;
    }

    if (
      typeof item.reminderDate === "string" &&
      EXPIRY_DATE_PATTERN.test(item.reminderDate)
    ) {
      if (parseCalendarDay(item.reminderDate) === undefined) {
        return item;
      }

      migrated = true;

      return {
        ...item,
        reminderDate: `${item.reminderDate} 09:00`,
      };
    }

    return item;
  });

  const invalidIndex = normalizedReminders.findIndex(
    (reminder) => !isValidReminder(reminder)
  );

  if (invalidIndex !== -1) {
    throw new Error(
      `Stored reminder at position ${invalidIndex + 1} has an invalid format.`
    );
  }

  const reminders = normalizedReminders.filter(isValidReminder);
  const ids = reminders.map((reminder) => reminder.id);

  if (new Set(ids).size !== ids.length) {
    throw new Error("Stored reminders data contains duplicate IDs.");
  }

  return { reminders, migrated };
}

export function createBackupData(
  reminders: Reminder[],
  exportedAt: string
): BackupData {
  return {
    app: APP_NAME,
    version: BACKUP_VERSION,
    exportedAt,
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      name: reminder.name,
      category: reminder.category,
      expiryDate: reminder.expiryDate,

      ...(reminder.reminderDate
        ? { reminderDate: reminder.reminderDate }
        : {}),

      ...(reminder.alerts
        ? {
            alerts: reminder.alerts.map((alert) => ({
              id: alert.id,
              reminderId: alert.reminderId,
              type: alert.type,
              ...(alert.offsetDays !== undefined
                ? { offsetDays: alert.offsetDays }
                : {}),
              scheduledDate: alert.scheduledDate,
              enabled: alert.enabled,
            })),
          }
        : {}),
    })),
  };
}

function isValidBackupReminder(value: unknown): value is Reminder {
  if (!isValidReminder(value)) {
    return false;
  }

  return (
    value.id.length <= MAX_REMINDER_ID_LENGTH &&
    value.name.length <= MAX_REMINDER_NAME_LENGTH &&
    value.category.length <= MAX_CATEGORY_LENGTH &&
    (value.reminderDate === undefined || value.reminderDate.length <= 16) &&
    (value.notificationId === undefined ||
      value.notificationId.length <= MAX_NOTIFICATION_ID_LENGTH) &&
    (value.alerts === undefined ||
      (value.alerts.length <= MAX_ALERTS_PER_REMINDER &&
        value.alerts.every(
          (alert) =>
            alert.id.length <= MAX_ALERT_ID_LENGTH &&
            alert.scheduledDate.length <= 64 &&
            (alert.notificationId === undefined ||
              alert.notificationId.length <= MAX_NOTIFICATION_ID_LENGTH)
        )))
  );
}

export function parseBackupJson(json: string): BackupData {
  if (json.length > MAX_BACKUP_JSON_LENGTH) {
    throw new Error("The selected backup file is too large.");
  }

  let data: unknown;

  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("The selected file contains invalid JSON.");
  }

  if (!isRecord(data)) {
    throw new Error("Invalid backup file.");
  }

  if (
    data.app !== APP_NAME ||
    (data.version !== 1 && data.version !== BACKUP_VERSION) ||
    typeof data.exportedAt !== "string" ||
    data.exportedAt.length > 32 ||
    !Number.isFinite(Date.parse(data.exportedAt)) ||
    new Date(data.exportedAt).toISOString() !== data.exportedAt ||
    !Array.isArray(data.reminders) ||
    data.reminders.length > MAX_BACKUP_REMINDERS ||
    !data.reminders.every(isValidBackupReminder)
  ) {
    throw new Error("This is not a valid ExpiryBox backup.");
  }

  const reminders = data.reminders;
  const totalAlerts = reminders.reduce(
    (total, reminder) => total + (reminder.alerts?.length ?? 0),
    0
  );

  if (totalAlerts > MAX_TOTAL_BACKUP_ALERTS) {
    throw new Error("The backup contains too many reminder alerts.");
  }

  const ids = reminders.map((reminder) => reminder.id);

  if (new Set(ids).size !== ids.length) {
    throw new Error("Backup contains duplicate reminder IDs.");
  }

  return createBackupData(reminders, data.exportedAt);
}

export function selectNewReminders(
  backupReminders: Reminder[],
  existingReminders: Reminder[]
): { reminders: Reminder[]; skipped: number } {
  const existingIds = new Set(
    existingReminders.map((reminder) => reminder.id)
  );
  const reminders = backupReminders
    .filter((reminder) => !existingIds.has(reminder.id))
    .map((reminder) => ({
      ...reminder,
      notificationId: undefined,
      alerts: reminder.alerts?.map((alert) => ({
        ...alert,
        notificationId: undefined,
      })),
    }));

  return {
    reminders,
    skipped: backupReminders.length - reminders.length,
  };
}

async function cancelScheduledNotifications(
  notificationIds: Iterable<string>,
  cancel: RestoreDependencies["cancel"]
): Promise<number> {
  let failures = 0;

  for (const notificationId of notificationIds) {
    try {
      await cancel(notificationId);
    } catch {
      failures += 1;
      console.error("Failed to clean up a scheduled restore notification.");
    }
  }

  return failures;
}

export async function restoreNewReminders(
  backupReminders: Reminder[],
  existingReminders: Reminder[],
  dependencies: RestoreDependencies
): Promise<RestoreSummary> {
  const selection = selectNewReminders(
    backupReminders,
    existingReminders
  );

  const scheduledNotificationIds = new Set<string>();
  let notificationsUnavailable = 0;
  let notificationsSkippedPast = 0;

  const now = dependencies.now?.() ?? Date.now();

  try {
    const notificationTargets: {
      reminder: Reminder;
      alert?: ReminderAlert;
      date: Date;
    }[] = [];

    for (const reminder of selection.reminders) {
      if (reminder.alerts !== undefined) {
        // Version 2: process every enabled alert independently.
        for (const alert of reminder.alerts) {
          if (!alert.enabled) {
            continue;
          }

          const date = parseStoredAlertDate(alert.scheduledDate);

          if (!date) {
            throw new Error(
              `Reminder "${reminder.name}" has an invalid alert date.`
            );
          }

          if (date.getTime() <= now) {
            notificationsSkippedPast += 1;
            continue;
          }

          notificationTargets.push({
            reminder,
            alert,
            date,
          });
        }
      } else if (reminder.reminderDate) {
        // Version 1 compatibility: restore the original single alert.
        const date = parseReminderDateTime(reminder.reminderDate);

        if (!date) {
          throw new Error(
            `Reminder "${reminder.name}" has an invalid notification date.`
          );
        }

        if (date.getTime() <= now) {
          notificationsSkippedPast += 1;
          continue;
        }

        notificationTargets.push({ reminder, date });
      }
    }

    if (
      notificationTargets.length > 0 &&
      !(await dependencies.requestPermission())
    ) {
      notificationsUnavailable = notificationTargets.length;
    } else {
      for (const target of notificationTargets) {
      let notificationId: string | null;

      try {
        notificationId = await dependencies.schedule(
          target.reminder.name,
          target.date,
          target.reminder.id,
          target.alert?.type
        );
      } catch {
        console.error("Failed to schedule a restored reminder alert.");
        notificationsUnavailable += 1;
        continue;
      }

        if (!notificationId) {
          notificationsUnavailable += 1;
          continue;
        }

        scheduledNotificationIds.add(notificationId);

        if (target.alert) {
          target.alert.notificationId = notificationId;
        } else {
          target.reminder.notificationId = notificationId;
        }
      }
    }

    const mergeResult = await dependencies.merge(selection.reminders);

    const importedIds = new Set(
      mergeResult.imported.map((reminder) => reminder.id)
    );

    const importedNotificationIds = new Set<string>();

    for (const reminder of mergeResult.imported) {
      if (reminder.notificationId) {
        importedNotificationIds.add(reminder.notificationId);
      }

      for (const alert of reminder.alerts ?? []) {
        if (alert.notificationId) {
          importedNotificationIds.add(alert.notificationId);
        }
      }
    }

    const unusedNotificationIds = [...scheduledNotificationIds].filter(
      (id) => !importedNotificationIds.has(id)
    );

    const notificationCleanupFailed =
      await cancelScheduledNotifications(
        unusedNotificationIds,
        dependencies.cancel
      );

    return {
      imported: mergeResult.imported.length,
      skipped: backupReminders.length - mergeResult.imported.length,
      notificationsScheduled: importedNotificationIds.size,
      notificationsUnavailable,
      notificationsSkippedPast,
      notificationCleanupFailed,
    };
  } catch (error) {
    const cleanupFailures = await cancelScheduledNotifications(
      scheduledNotificationIds,
      dependencies.cancel
    );

    if (cleanupFailures > 0) {
      console.error("Restore rollback could not cancel every notification.");

      const message =
        error instanceof Error ? error.message : "Backup restore failed.";
      throw new Error(
        `${message} ${cleanupFailures} scheduled notification(s) could not be canceled.`
      );
    }

    throw error;
  }
}
