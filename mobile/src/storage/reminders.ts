
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isValidReminder,
  parseStoredReminders,
} from "./backup-domain";
import { getDatabase } from "./database";

export type Reminder = {
  id: string;
  name: string;
  category: string;
  expiryDate: string;
  reminderDate?: string;
  notificationId?: string;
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

async function migrateLegacyStorage(
  db: Awaited<ReturnType<typeof getDatabase>>
): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    MIGRATION_KEY
  );

  if (migration?.value === "complete") {
    return;
  }

  const legacyData = await AsyncStorage.getItem(
    LEGACY_STORAGE_KEY
  );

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
    }

    for (const reminder of reminders) {
      const stored = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM reminders WHERE id = ?",
        reminder.id
      );

      if (!stored) {
        throw new Error(
          `Migration verification failed for reminder: ${reminder.id}`
        );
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
    }));
  });
}

export async function saveReminder(
  reminder: Reminder
): Promise<void> {
  if (!isValidReminder(reminder)) {
    throw new Error("Reminder data is invalid.");
  }

  return withStorageLock(async () => {
    const db = await readyDatabase();

    await db.runAsync(
      `INSERT INTO reminders
       (id, name, category, expiryDate, reminderDate, notificationId)
       VALUES (?, ?, ?, ?, ?, ?)`,
      reminder.id,
      reminder.name,
      reminder.category,
      reminder.expiryDate,
      reminder.reminderDate ?? null,
      reminder.notificationId ?? null
    );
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

  return withStorageLock(async () => {
    const db = await readyDatabase();

    const result = await db.runAsync(
      `UPDATE reminders
       SET name = ?, category = ?, expiryDate = ?,
           reminderDate = ?, notificationId = ?
       WHERE id = ?`,
      updatedReminder.name,
      updatedReminder.category,
      updatedReminder.expiryDate,
      updatedReminder.reminderDate ?? null,
      updatedReminder.notificationId ?? null,
      updatedReminder.id
    );

    if (result.changes === 0) {
      throw new Error("Reminder not found.");
    }
  });
}

export async function mergeReminders(
  incomingReminders: Reminder[]
): Promise<{ imported: Reminder[]; skipped: number }> {
  if (!incomingReminders.every(isValidReminder)) {
    throw new Error("Reminder data is invalid.");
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
          reminder.reminderDate ?? null,
          reminder.notificationId ?? null
        );

        if (result.changes > 0) {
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
