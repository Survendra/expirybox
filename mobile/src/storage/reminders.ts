
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isValidReminder,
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

let storageQueue: Promise<void> = Promise.resolve();

function withStorageLock<T>(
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

function validateAlerts(
  reminderId: string,
  alerts: ReminderAlert[]
): void {
  const ids = new Set<string>();

  for (const alert of alerts) {
    if (
      !alert.id ||
      alert.reminderId !== reminderId ||
      !["preset", "custom"].includes(alert.type) ||
      !alert.scheduledDate ||
      typeof alert.enabled !== "boolean" ||
      ids.has(alert.id)
    ) {
      throw new Error("Reminder alert data is invalid.");
    }

    if (
      alert.type === "preset" &&
      (!Number.isInteger(alert.offsetDays) ||
        (alert.offsetDays ?? 0) < 0)
    ) {
      throw new Error("Preset alert offset is invalid.");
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

  if (migration?.value === "complete") return;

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

  // Original AsyncStorage data is deliberately retained.
}

async function readyDatabase() {
  const db = await getDatabase();
  await migrateLegacyStorage(db);
  return db;
}

export async function getReminders(): Promise<Reminder[]> {
  return withStorageLock(async () => {
    const db = await readyDatabase();

    const reminders = await db.getAllAsync<{
      id: string;
      name: string;
      category: string;
      expiryDate: string;
      reminderDate: string | null;
      notificationId: string | null;
    }>(
      `SELECT id, name, category, expiryDate,
              reminderDate, notificationId
       FROM reminders`
    );

    const alerts = await db.getAllAsync<{
      id: string;
      reminderId: string;
      type: "preset" | "custom";
      offsetDays: number | null;
      scheduledDate: string;
      notificationId: string | null;
      enabled: number;
    }>(
      `SELECT id, reminderId, type, offsetDays,
              scheduledDate, notificationId, enabled
       FROM reminder_alerts`
    );

    return reminders.map((reminder) => ({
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
      alerts: alerts
        .filter((alert) => alert.reminderId === reminder.id)
        .map((alert) => ({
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
    }));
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

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO reminders
         (id, name, category, expiryDate, reminderDate, notificationId)
         VALUES (?, ?, ?, ?, ?, ?)`,
        reminder.id,
        reminder.name,
        reminder.category,
        reminder.expiryDate,
        alerts[0]?.scheduledDate ?? reminder.reminderDate ?? null,
        alerts[0]?.notificationId ?? reminder.notificationId ?? null
      );

      await insertReminderAlerts(db, reminder.id, alerts);
    });
  });
}

export async function getReminderById(
  id: string
): Promise<Reminder | undefined> {
  const reminders = await getReminders();
  return reminders.find((reminder) => reminder.id === id);
}

export async function deleteReminder(id: string): Promise<void> {
  return withStorageLock(async () => {
    const db = await readyDatabase();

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

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.withTransactionAsync(async () => {
      const result = await db.runAsync(
        `UPDATE reminders
         SET name = ?, category = ?, expiryDate = ?,
             reminderDate = ?, notificationId = ?
         WHERE id = ?`,
        updatedReminder.name,
        updatedReminder.category,
        updatedReminder.expiryDate,
        alerts[0]?.scheduledDate ?? updatedReminder.reminderDate ?? null,
        alerts[0]?.notificationId ?? updatedReminder.notificationId ?? null,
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

  for (const reminder of incomingReminders) {
    validateAlerts(reminder.id, getReminderAlerts(reminder));
  }

  return withStorageLock(async () => {
    const db = await readyDatabase();
    const imported: Reminder[] = [];

    await db.withTransactionAsync(async () => {
      for (const reminder of incomingReminders) {
        const result = await db.runAsync(
          `INSERT OR IGNORE INTO reminders
           (id, name, category, expiryDate, reminderDate, notificationId)
           VALUES (?, ?, ?, ?, ?, ?)`,
          reminder.id,
          reminder.name,
          reminder.category,
          reminder.expiryDate,
          reminder.alerts?.[0]?.scheduledDate ??
            reminder.reminderDate ?? null,
          reminder.alerts?.[0]?.notificationId ??
            reminder.notificationId ?? null
        );

        if (result.changes > 0) {
          await insertReminderAlerts(
            db,
            reminder.id,
            getReminderAlerts(reminder)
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
