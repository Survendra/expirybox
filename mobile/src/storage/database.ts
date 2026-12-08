
import * as SQLite from "expo-sqlite";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

const DATABASE_NAME = "expirybox.db";
const ENCRYPTION_KEY_NAME = "expirybox_database_key";

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function getEncryptionKey(): Promise<string> {
  let key = await SecureStore.getItemAsync(ENCRYPTION_KEY_NAME);

  if (key) {
    return key;
  }

  const randomBytes = await Crypto.getRandomBytesAsync(32);
  key = bytesToHex(randomBytes);

  await SecureStore.setItemAsync(ENCRYPTION_KEY_NAME, key);

  const verifiedKey = await SecureStore.getItemAsync(
    ENCRYPTION_KEY_NAME
  );

  if (verifiedKey !== key) {
    throw new Error("Unable to securely store the database key.");
  }

  return key;
}

async function initializeDatabase(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

  try {
    // Never continue if the native binary does not support SQLCipher.
    const cipher = await db.getFirstAsync<{
      cipher_version: string;
    }>("PRAGMA cipher_version");

    if (!cipher?.cipher_version) {
      throw new Error(
        "SQLCipher is unavailable. Build ExpiryBox with useSQLCipher enabled."
      );
    }

    const key = await getEncryptionKey();

    // The key is generated locally as hexadecimal, not user-provided SQL.
    await db.execAsync(`PRAGMA key = "x'${key}'"`);

    // Verify that the database can be read using this key.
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
    `);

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
