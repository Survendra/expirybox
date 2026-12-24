import type { Reminder, ReminderAlert } from "./reminders";

export type RemoteReminderRow = {
  id: string;
  user_id: string;
  name: string;
  category: string;
  expiry_date: string;
  reminder_date: string | null;
  updated_at: string;
  deleted_at: string | null;
};

export type RemoteReminderAlertRow = {
  id: string;
  reminder_id: string;
  user_id: string;
  type: "preset" | "custom";
  offset_days: number | null;
  scheduled_date: string;
  enabled: boolean;
  updated_at: string;
  deleted_at: string | null;
};

export type LocalSyncReminder = Reminder & {
  updatedAt?: string;
  deletedAt?: string | null;
  syncState?: "synced" | "pending" | "deleted";
};

function parseTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Convert a local reminder to a cloud row.
 * Device-specific notificationId is intentionally omitted.
 */
export function toRemoteReminderRow(
  reminder: LocalSyncReminder,
  userId: string,
  fallbackTimestamp: string
): RemoteReminderRow {
  return {
    id: reminder.id,
    user_id: userId,
    name: reminder.name,
    category: reminder.category,
    expiry_date: reminder.expiryDate,
    reminder_date: reminder.reminderDate ?? null,
    updated_at: reminder.updatedAt ?? fallbackTimestamp,
    deleted_at: reminder.deletedAt ?? null,
  };
}

/**
 * Convert a local reminder alert to a cloud row.
 * Device-specific notificationId is intentionally omitted.
 */
export function toRemoteAlertRow(
  alert: ReminderAlert,
  userId: string,
  updatedAt: string,
  deletedAt: string | null = null
): RemoteReminderAlertRow {
  return {
    id: alert.id,
    reminder_id: alert.reminderId,
    user_id: userId,
    type: alert.type,
    offset_days: alert.offsetDays ?? null,
    scheduled_date: alert.scheduledDate,
    enabled: alert.enabled,
    updated_at: updatedAt,
    deleted_at: deletedAt,
  };
}

/**
 * Convert a remote reminder row + its active alerts into a local Reminder.
 */
export function fromRemoteReminderRows(
  row: RemoteReminderRow,
  alertRows: RemoteReminderAlertRow[]
): LocalSyncReminder {
  const activeAlerts: ReminderAlert[] = alertRows
    .filter((alert) => !alert.deleted_at)
    .map((alert) => ({
      id: alert.id,
      reminderId: alert.reminder_id,
      type: alert.type,
      ...(alert.offset_days !== null ? { offsetDays: alert.offset_days } : {}),
      scheduledDate: alert.scheduled_date,
      enabled: alert.enabled,
    }));

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    expiryDate: row.expiry_date,
    ...(row.reminder_date ? { reminderDate: row.reminder_date } : {}),
    alerts: activeAlerts,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    syncState: row.deleted_at ? "deleted" : "synced",
  };
}

/**
 * Last-Write-Wins conflict resolution.
 * Returns true if the remote row should replace the local row.
 */
export function shouldApplyRemoteRecord(
  localUpdatedAt: string | null | undefined,
  remoteUpdatedAt: string | null | undefined
): boolean {
  return parseTimestamp(remoteUpdatedAt) >= parseTimestamp(localUpdatedAt);
}

/**
 * Compute the next delta-sync cursor from a set of server timestamps.
 */
export function getNextSyncCursor(
  currentCursor: string | null,
  timestamps: (string | null | undefined)[]
): string | null {
  let latest = currentCursor;
  let latestMs = parseTimestamp(currentCursor);

  for (const timestamp of timestamps) {
    const ms = parseTimestamp(timestamp);
    if (timestamp && ms > latestMs) {
      latest = timestamp;
      latestMs = ms;
    }
  }

  return latest;
}

/**
 * Select local reminders that should be uploaded during first-login merge.
 */
export function selectLocalRemindersToMigrate(
  localReminders: LocalSyncReminder[],
  existingRemoteIds: Iterable<string>
): LocalSyncReminder[] {
  const remoteIdSet = new Set(existingRemoteIds);
  return localReminders.filter(
    (reminder) => !reminder.deletedAt && !remoteIdSet.has(reminder.id)
  );
}
