
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isValidReminder,
  parseReminderDateTime,
  parseStoredAlertDate,
  parseStoredReminders,
} from "./backup-domain";
import { getDatabase } from "./database";

export type ReminderAlert = {
  id: string;
  reminderId: string;
  type: "preset" | "custom";
  offsetDays?: number;
  scheduledDate: string;
  notificationId?: string;
  enabled: boolean;
};

export type Reminder = {
  id: string;
  name: string;
  category: string;
  expiryDate: string;
  reminderDate?: string;
  notificationId?: string;
  alerts?: ReminderAlert[];
};

const LEGACY_STORAGE_KEY = "@expirybox_reminders";
const MIGRATION_KEY = "async_storage_migration_v1";
const REMINDER_DATE_FORMAT_MIGRATION_KEY = "reminder_date_format_v1";
const REMINDER_ALERT_DATE_FORMAT_MIGRATION_KEY =
  "reminder_alert_date_format_v1";

let storageQueue: Promise<void> = Promise.resolve();
let databaseMigrationsPromise: Promise<void> | null = null;

export function withStorageLock<T>(
  operation: () => Promise<T>
): Promise<T> {
  const result = storageQueue.then(operation, operation);

  storageQueue = result.then(
    () => undefined,
    () => undefined
  );

  return result;
}

function getReminderAlerts(reminder: Reminder): ReminderAlert[] {
  if (reminder.alerts !== undefined) {
    return reminder.alerts;
  }

  // Backward compatibility with the original single-alert structure.
  if (reminder.reminderDate) {
    return [{
      id: `legacy:${reminder.id}`,
      reminderId: reminder.id,
      type: "custom",
      scheduledDate: reminder.reminderDate,
      ...(reminder.notificationId
        ? { notificationId: reminder.notificationId }
        : {}),
      enabled: true,
    }];
  }

  return [];
}

function formatReminderDateTime(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function getLegacyReminderFields(alerts: ReminderAlert[]): {
  reminderDate: string | null;
  notificationId: string | null;
} {
  const firstEnabledAlert = alerts.find((alert) => alert.enabled);
  if (!firstEnabledAlert) {
    return { reminderDate: null, notificationId: null };
  }

  const date = parseStoredAlertDate(firstEnabledAlert.scheduledDate);

  if (!date) {
    throw new Error("Reminder alert data is invalid.");
  }

  return {
    reminderDate: formatReminderDateTime(date),
    notificationId: firstEnabledAlert.notificationId ?? null,
  };
}

function validateAlerts(
  reminderId: string,
  alerts: ReminderAlert[]
): void {
  const ids = new Set<string>();

  for (const alert of alerts) {
    if (
      typeof alert.id !== "string" ||
      !alert.id.trim() ||
      alert.reminderId !== reminderId ||
      !["preset", "custom"].includes(alert.type) ||
      typeof alert.scheduledDate !== "string" ||
      typeof alert.enabled !== "boolean" ||
      ids.has(alert.id)
    ) {
      throw new Error("Reminder alert data is invalid.");
    }

    if (!parseStoredAlertDate(alert.scheduledDate)) {
      throw new Error("Reminder alert date is invalid.");
    }

    if (
      alert.type === "preset" &&
      (!Number.isInteger(alert.offsetDays) ||
        (alert.offsetDays ?? 0) <= 0)
    ) {
      throw new Error("Preset alert offset is invalid.");
    }

    if (
      alert.notificationId !== undefined &&
      (typeof alert.notificationId !== "string" ||
        !alert.notificationId.trim())
    ) {
      throw new Error("Reminder notification ID is invalid.");
    }

    ids.add(alert.id);
  }
}

async function insertReminderAlerts(
  db: Awaited<ReturnType<typeof getDatabase>>,
  reminderId: string,
  alerts: ReminderAlert[]
): Promise<void> {
  validateAlerts(reminderId, alerts);

  for (const alert of alerts) {
    await db.runAsync(
      `INSERT INTO reminder_alerts
       (id, reminderId, type, offsetDays, scheduledDate,
        notificationId, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      alert.id,
      reminderId,
      alert.type,
      alert.offsetDays ?? null,
      alert.scheduledDate,
      alert.notificationId ?? null,
      alert.enabled ? 1 : 0
    );
  }
}

async function replaceReminderAlerts(
  db: Awaited<ReturnType<typeof getDatabase>>,
  reminderId: string,
  alerts: ReminderAlert[]
): Promise<void> {
  validateAlerts(reminderId, alerts);

  await db.runAsync(
    "DELETE FROM reminder_alerts WHERE reminderId = ?",
    reminderId
  );

  await insertReminderAlerts(db, reminderId, alerts);
}

async function migrateLegacyStorage(
  db: Awaited<ReturnType<typeof getDatabase>>
): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    MIGRATION_KEY
  );

  if (migration?.value === "complete") {
    try {
      await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      throw new Error(
        "Reminder data was migrated, but its plaintext legacy copy could not be removed. Please restart the app to retry cleanup."
      );
    }

    return;
  }

  const legacyData = await AsyncStorage.getItem(LEGACY_STORAGE_KEY);
  let reminders: Reminder[] = [];

  if (legacyData) {
    let parsedData: unknown;

    try {
      parsedData = JSON.parse(legacyData);
    } catch {
      throw new Error(
        "Existing reminder data is corrupted. Migration stopped to protect your data."
      );
    }

    reminders = parseStoredReminders(parsedData).reminders;
  }

  await db.withTransactionAsync(async () => {
    for (const reminder of reminders) {
      await db.runAsync(
        `INSERT OR IGNORE INTO reminders
         (id, name, category, expiryDate, reminderDate, notificationId)
         VALUES (?, ?, ?, ?, ?, ?)`,
        reminder.id,
        reminder.name,
        reminder.category,
        reminder.expiryDate,
        reminder.reminderDate ?? null,
        reminder.notificationId ?? null
      );

      const existing = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM reminders WHERE id = ?",
        reminder.id
      );

      if (!existing) {
        throw new Error(
          `Migration verification failed for reminder: ${reminder.id}`
        );
      }

      const alerts = getReminderAlerts(reminder);
      const existingAlerts = await db.getAllAsync<{ id: string }>(
        "SELECT id FROM reminder_alerts WHERE reminderId = ?",
        reminder.id
      );

      if (existingAlerts.length === 0 && alerts.length > 0) {
        await insertReminderAlerts(db, reminder.id, alerts);
      }
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO app_metadata (key, value)
       VALUES (?, ?)`,
      MIGRATION_KEY,
      "complete"
    );
  });

  try {
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    throw new Error(
      "Reminder data was migrated, but its plaintext legacy copy could not be removed. Please restart the app to retry cleanup."
    );
  }
}

async function migrateReminderDateFormat(
  db: Awaited<ReturnType<typeof getDatabase>>
): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    REMINDER_DATE_FORMAT_MIGRATION_KEY
  );

  if (migration?.value === "complete") return;

  await db.withTransactionAsync(async () => {
    const reminders = await db.getAllAsync<{
      id: string;
      reminderDate: string | null;
    }>("SELECT id, reminderDate FROM reminders WHERE reminderDate IS NOT NULL");

    for (const reminder of reminders) {
      const { reminderDate } = reminder;
      if (!reminderDate || parseReminderDateTime(reminderDate)) continue;

      const dateOnlyMatch = /^\d{2}\/\d{2}\/\d{4}$/.test(reminderDate);
      const date = dateOnlyMatch
        ? parseReminderDateTime(`${reminderDate} 09:00`)
        : new Date(reminderDate);

      if (!date || !Number.isFinite(date.getTime())) {
        throw new Error(
          `Stored reminder "${reminder.id}" has an invalid alert date.`
        );
      }

      await db.runAsync(
        "UPDATE reminders SET reminderDate = ? WHERE id = ?",
        formatReminderDateTime(date),
        reminder.id
      );
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO app_metadata (key, value)
       VALUES (?, ?)`,
      REMINDER_DATE_FORMAT_MIGRATION_KEY,
      "complete"
    );
  });
}

async function migrateReminderAlertDateFormat(
  db: Awaited<ReturnType<typeof getDatabase>>
): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    REMINDER_ALERT_DATE_FORMAT_MIGRATION_KEY
  );

  if (migration?.value === "complete") return;

  await db.withTransactionAsync(async () => {
    const alerts = await db.getAllAsync<{
      id: string;
      scheduledDate: string;
    }>("SELECT id, scheduledDate FROM reminder_alerts");

    for (const alert of alerts) {
      const date = parseStoredAlertDate(alert.scheduledDate);

      if (!date) {
        throw new Error(
          `Stored alert "${alert.id}" has an invalid scheduled date.`
        );
      }

      const normalizedDate = date.toISOString();

      if (normalizedDate !== alert.scheduledDate) {
        await db.runAsync(
          "UPDATE reminder_alerts SET scheduledDate = ? WHERE id = ?",
          normalizedDate,
          alert.id
        );
      }
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO app_metadata (key, value)
       VALUES (?, ?)`,
      REMINDER_ALERT_DATE_FORMAT_MIGRATION_KEY,
      "complete"
    );
  });
}

async function readyDatabase() {
  const db = await getDatabase();

  if (!databaseMigrationsPromise) {
    databaseMigrationsPromise = (async () => {
      await migrateLegacyStorage(db);
      await migrateReminderDateFormat(db);
      await migrateReminderAlertDateFormat(db);
    })().catch((error) => {
      databaseMigrationsPromise = null;
      throw error;
    });
  }

  await databaseMigrationsPromise;
  return db;
}

type StoredReminder = {
  id: string;
  name: string;
  category: string;
  expiryDate: string;
  reminderDate: string | null;
  notificationId: string | null;
};

type StoredReminderAlert = {
  id: string;
  reminderId: string;
  type: "preset" | "custom";
  offsetDays: number | null;
  scheduledDate: string;
  notificationId: string | null;
  enabled: number;
};

function mapStoredReminder(
  reminder: StoredReminder,
  alerts: StoredReminderAlert[]
): Reminder {
  const mappedReminder: Reminder = {
    id: reminder.id,
    name: reminder.name,
    category: reminder.category,
    expiryDate: reminder.expiryDate,
    ...(reminder.reminderDate
      ? { reminderDate: reminder.reminderDate }
      : {}),
    ...(reminder.notificationId
      ? { notificationId: reminder.notificationId }
      : {}),
    alerts: alerts.map((alert) => ({
      id: alert.id,
      reminderId: alert.reminderId,
      type: alert.type,
      ...(alert.offsetDays !== null
        ? { offsetDays: alert.offsetDays }
        : {}),
      scheduledDate: alert.scheduledDate,
      ...(alert.notificationId
        ? { notificationId: alert.notificationId }
        : {}),
      enabled: alert.enabled === 1,
    })),
  };

  if (!isValidReminder(mappedReminder)) {
    throw new Error(
      `Stored reminder "${reminder.id}" contains invalid data. Restore a valid backup or contact support.`
    );
  }

  return mappedReminder;
}

export async function getReminders(): Promise<Reminder[]> {
  return withStorageLock(async () => {
    const db = await readyDatabase();

    const reminders = await db.getAllAsync<StoredReminder>(
      `SELECT id, name, category, expiryDate,
              reminderDate, notificationId
       FROM reminders
       WHERE deletedAt IS NULL`
    );

    const alerts = await db.getAllAsync<StoredReminderAlert>(
      `SELECT id, reminderId, type, offsetDays,
              scheduledDate, notificationId, enabled
       FROM reminder_alerts
       WHERE deletedAt IS NULL`
    );

    const alertsByReminderId = new Map<string, StoredReminderAlert[]>();

    for (const alert of alerts) {
      const reminderAlerts =
        alertsByReminderId.get(alert.reminderId) ?? [];
      reminderAlerts.push(alert);
      alertsByReminderId.set(alert.reminderId, reminderAlerts);
    }

    return reminders.map((reminder) =>
      mapStoredReminder(
        reminder,
        alertsByReminderId.get(reminder.id) ?? []
      )
    );
  });
}

export async function saveReminder(
  reminder: Reminder
): Promise<void> {
  if (!isValidReminder(reminder)) {
    throw new Error("Reminder data is invalid.");
  }

  const alerts = getReminderAlerts(reminder);
  validateAlerts(reminder.id, alerts);
  const legacyFields = getLegacyReminderFields(alerts);
  const now = new Date().toISOString();

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO reminders
         (id, name, category, expiryDate, reminderDate, notificationId,
          updatedAt, deletedAt, syncState)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        reminder.id,
        reminder.name,
        reminder.category,
        reminder.expiryDate,
        legacyFields.reminderDate,
        legacyFields.notificationId,
        now
      );

      await insertReminderAlerts(db, reminder.id, alerts);
      await db.runAsync(
        `UPDATE reminder_alerts
         SET updatedAt = ?, deletedAt = NULL, syncState = 'pending'
         WHERE reminderId = ?`,
        now,
        reminder.id
      );
    });
  });
}

export async function getReminderById(
  id: string
): Promise<Reminder | undefined> {
  return withStorageLock(async () => {
    const db = await readyDatabase();
    const reminder = await db.getFirstAsync<StoredReminder>(
      `SELECT id, name, category, expiryDate,
              reminderDate, notificationId
       FROM reminders
       WHERE id = ? AND deletedAt IS NULL`,
      id
    );

    if (!reminder) return undefined;

    const alerts = await db.getAllAsync<StoredReminderAlert>(
      `SELECT id, reminderId, type, offsetDays,
              scheduledDate, notificationId, enabled
       FROM reminder_alerts
       WHERE reminderId = ? AND deletedAt IS NULL`,
      id
    );

    return mapStoredReminder(reminder, alerts);
  });
}

export async function deleteReminder(id: string): Promise<void> {
  return withStorageLock(async () => {
    const db = await readyDatabase();
    const owner = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_metadata WHERE key = 'sync_owner_user_id'"
    );

    if (owner?.value) {
      const now = new Date().toISOString();
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE reminders
           SET deletedAt = ?, updatedAt = ?, syncState = 'deleted', notificationId = NULL
           WHERE id = ?`,
          now,
          now,
          id
        );
        await db.runAsync(
          `UPDATE reminder_alerts
           SET deletedAt = ?, updatedAt = ?, syncState = 'deleted', notificationId = NULL
           WHERE reminderId = ?`,
          now,
          now,
          id
        );
      });
      return;
    }

    await db.runAsync(
      "DELETE FROM reminders WHERE id = ?",
      id
    );
  });
}

export async function updateReminder(
  updatedReminder: Reminder
): Promise<void> {
  if (!isValidReminder(updatedReminder)) {
    throw new Error("Reminder data is invalid.");
  }

  const alerts = getReminderAlerts(updatedReminder);
  validateAlerts(updatedReminder.id, alerts);
  const legacyFields = getLegacyReminderFields(alerts);
  const now = new Date().toISOString();

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      const result = await db.runAsync(
        `UPDATE reminders
         SET name = ?, category = ?, expiryDate = ?,
             reminderDate = ?, notificationId = ?,
             updatedAt = ?, deletedAt = NULL, syncState = 'pending'
         WHERE id = ?`,
        updatedReminder.name,
        updatedReminder.category,
        updatedReminder.expiryDate,
        legacyFields.reminderDate,
        legacyFields.notificationId,
        now,
        updatedReminder.id
      );

      if (result.changes === 0) {
        throw new Error("Reminder not found.");
      }

      await replaceReminderAlerts(
        db,
        updatedReminder.id,
        alerts
      );
      await db.runAsync(
        `UPDATE reminder_alerts
         SET updatedAt = ?, deletedAt = NULL, syncState = 'pending'
         WHERE reminderId = ?`,
        now,
        updatedReminder.id
      );
    });
  });
}

export async function saveReminderNotificationState(
  reminder: Reminder
): Promise<void> {
  if (!isValidReminder(reminder)) {
    throw new Error("Reminder data is invalid.");
  }

  const alerts = getReminderAlerts(reminder);
  validateAlerts(reminder.id, alerts);
  const legacyFields = getLegacyReminderFields(alerts);

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE reminders
         SET reminderDate = ?, notificationId = ?
         WHERE id = ?`,
        legacyFields.reminderDate,
        legacyFields.notificationId,
        reminder.id
      );

      for (const alert of alerts) {
        await db.runAsync(
          `UPDATE reminder_alerts
           SET notificationId = ?
           WHERE id = ? AND reminderId = ?`,
          alert.notificationId ?? null,
          alert.id,
          reminder.id
        );
      }
    });
  });
}

export async function clearReminderNotificationIds(): Promise<void> {
  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        "UPDATE reminders SET notificationId = NULL"
      );
      await db.runAsync(
        "UPDATE reminder_alerts SET notificationId = NULL"
      );
    });
  });
}

export async function mergeReminders(
  incomingReminders: Reminder[]
): Promise<{ imported: Reminder[]; skipped: number }> {
  if (!incomingReminders.every(isValidReminder)) {
    throw new Error("Reminder data is invalid.");
  }

  const incomingIds = incomingReminders.map((reminder) => reminder.id);
  if (new Set(incomingIds).size !== incomingIds.length) {
    throw new Error("Reminder data contains duplicate IDs.");
  }

  const validatedReminders = incomingReminders.map((reminder) => {
    const alerts = getReminderAlerts(reminder);
    validateAlerts(reminder.id, alerts);

    return {
      reminder,
      alerts,
      legacyFields: getLegacyReminderFields(alerts),
    };
  });

  return withStorageLock(async () => {
    const db = await readyDatabase();
    const imported: Reminder[] = [];

    await db.withTransactionAsync(async () => {
      for (const { reminder, alerts, legacyFields } of validatedReminders) {
        const result = await db.runAsync(
          `INSERT OR IGNORE INTO reminders
           (id, name, category, expiryDate, reminderDate, notificationId)
           VALUES (?, ?, ?, ?, ?, ?)`,
          reminder.id,
          reminder.name,
          reminder.category,
          reminder.expiryDate,
          legacyFields.reminderDate,
          legacyFields.notificationId
        );

        if (result.changes > 0) {
          await insertReminderAlerts(
            db,
            reminder.id,
            alerts
          );

          imported.push(reminder);
        }
      }
    });

    return {
      imported,
      skipped: incomingReminders.length - imported.length,
    };
  });
}
