
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

const DATABASE_NAME = "expirybox.db";
const ENCRYPTION_KEY_NAME = "expirybox_database_key";
const ALERT_MIGRATION_KEY = "multiple_alerts_migration_v1";
const DATABASE_KEY_PATTERN = /^[0-9a-f]{64}$/i;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function getEncryptionKey(): Promise<string> {
  let key = await SecureStore.getItemAsync(ENCRYPTION_KEY_NAME);

  if (key) {
    if (!DATABASE_KEY_PATTERN.test(key)) {
      throw new Error("The stored database encryption key is invalid.");
    }

    return key.toLowerCase();
  }

  const randomBytes = await Crypto.getRandomBytesAsync(32);
  key = bytesToHex(randomBytes);

  if (!DATABASE_KEY_PATTERN.test(key)) {
    throw new Error("Unable to generate a valid database encryption key.");
  }

  await SecureStore.setItemAsync(ENCRYPTION_KEY_NAME, key, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });

  const verifiedKey = await SecureStore.getItemAsync(
    ENCRYPTION_KEY_NAME
  );

  if (verifiedKey !== key) {
    throw new Error("Unable to securely store the database key.");
  }

  return key;
}

async function migrateExistingAlerts(
  db: SQLite.SQLiteDatabase
): Promise<void> {
  const migration = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    ALERT_MIGRATION_KEY
  );

  if (migration?.value === "complete") return;

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT OR IGNORE INTO reminder_alerts
       (id, reminderId, type, offsetDays, scheduledDate,
        notificationId, enabled)
       SELECT
         'legacy:' || id,
         id,
         'custom',
         NULL,
         reminderDate,
         notificationId,
         1
       FROM reminders
       WHERE reminderDate IS NOT NULL`
    );

    const invalidCount = await db.getFirstAsync<{
      count: number;
    }>(
      `SELECT COUNT(*) AS count
       FROM reminders r
       WHERE r.reminderDate IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM reminder_alerts a
         WHERE a.id = 'legacy:' || r.id
       )`
    );

    if ((invalidCount?.count ?? 0) > 0) {
      throw new Error(
        "Alert migration verification failed. Existing data was preserved."
      );
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO app_metadata (key, value)
       VALUES (?, ?)`,
      ALERT_MIGRATION_KEY,
      "complete"
    );
  });
}

async function ensureColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${table})`
  );

  if (!columns.some((col) => col.name === column)) {
    await db.execAsync(
      `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`
    );
  }
}

async function migrateSyncColumns(
  db: SQLite.SQLiteDatabase
): Promise<void> {
  await ensureColumn(db, "reminders", "updatedAt", "TEXT");
  await ensureColumn(db, "reminders", "deletedAt", "TEXT");
  await ensureColumn(
    db,
    "reminders",
    "syncState",
    "TEXT NOT NULL DEFAULT 'pending'"
  );
  await ensureColumn(db, "reminder_alerts", "updatedAt", "TEXT");
  await ensureColumn(db, "reminder_alerts", "deletedAt", "TEXT");
  await ensureColumn(
    db,
    "reminder_alerts",
    "syncState",
    "TEXT NOT NULL DEFAULT 'pending'"
  );
}

async function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

  try {
    const cipher = await db.getFirstAsync<{
      cipher_version: string;
    }>("PRAGMA cipher_version");

    if (!cipher?.cipher_version) {
      throw new Error(
        "SQLCipher is unavailable. Build ExpiryBox with useSQLCipher enabled."
      );
    }

    const key = await getEncryptionKey();

    if (!DATABASE_KEY_PATTERN.test(key)) {
      throw new Error("The database encryption key is invalid.");
    }

    await db.execAsync(`PRAGMA key = "x'${key.toLowerCase()}'"`);

    await db.getFirstAsync("SELECT count(*) FROM sqlite_master");

    await db.execAsync(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        expiryDate TEXT NOT NULL,
        reminderDate TEXT,
        notificationId TEXT
      );

      CREATE TABLE IF NOT EXISTS app_metadata (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reminder_alerts (
        id TEXT PRIMARY KEY NOT NULL,
        reminderId TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('preset', 'custom')),
        offsetDays INTEGER,
        scheduledDate TEXT NOT NULL,
        notificationId TEXT,
        enabled INTEGER NOT NULL DEFAULT 1
          CHECK (enabled IN (0, 1)),
        FOREIGN KEY (reminderId)
          REFERENCES reminders(id)
          ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_reminder_alerts_reminder
      ON reminder_alerts(reminderId);
    `);

    await migrateExistingAlerts(db);
    await migrateSyncColumns(db);

    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = initializeDatabase().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}
