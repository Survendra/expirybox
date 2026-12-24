import { getSupabaseClient } from "@/lib/supabase";
import { getDatabase } from "./database";
import {
  clearReminderNotificationIds,
  withStorageLock,
} from "./reminders";
import {
  cancelScheduledReminderNotifications,
  rescheduleEnabledReminderNotifications,
} from "./notifications";
import {
  fromRemoteReminderRows,
  getNextSyncCursor,
  shouldApplyRemoteRecord,
  toRemoteAlertRow,
  toRemoteReminderRow,
  type LocalSyncReminder,
  type RemoteReminderAlertRow,
  type RemoteReminderRow,
} from "./sync-domain";

const SYNC_OWNER_KEY = "sync_owner_user_id";
const SYNC_CURSOR_KEY = "sync_cursor_v1";
const LAST_SYNCED_KEY = "sync_last_synced_at";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SyncResult = {
  pushed: number;
  pulled: number;
  syncedAt: string;
};

type RawReminderRow = {
  id: string;
  name: string;
  category: string;
  expiryDate: string;
  reminderDate: string | null;
  notificationId: string | null;
  updatedAt: string | null;
  deletedAt: string | null;
  syncState: "synced" | "pending" | "deleted";
};

type RawAlertRow = {
  id: string;
  reminderId: string;
  type: "preset" | "custom";
  offsetDays: number | null;
  scheduledDate: string;
  notificationId: string | null;
  enabled: number;
  updatedAt: string | null;
  deletedAt: string | null;
  syncState: "synced" | "pending" | "deleted";
};

async function getMeta(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM app_metadata WHERE key = ?",
    key
  );
  return row?.value ?? null;
}

async function setMeta(key: string, value: string | null): Promise<void> {
  const db = await getDatabase();
  if (value === null) {
    await db.runAsync("DELETE FROM app_metadata WHERE key = ?", key);
    return;
  }

  await db.runAsync(
    "INSERT OR REPLACE INTO app_metadata (key, value) VALUES (?, ?)",
    key,
    value
  );
}

export async function getLastSyncedAt(): Promise<string | null> {
  return getMeta(LAST_SYNCED_KEY);
}

export async function setSyncOwnerUserId(userId: string | null): Promise<void> {
  await setMeta(SYNC_OWNER_KEY, userId);
}

export async function hasUnsyncedLocalChanges(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM reminders WHERE syncState != 'synced'"
  );
  return (row?.count ?? 0) > 0;
}

export async function clearLocalDataForSignOut(): Promise<void> {
  try {
    await cancelScheduledReminderNotifications();
  } catch {
    console.warn("Unable to cancel some scheduled notifications on sign out.");
  }

  await withStorageLock(async () => {
    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync("DELETE FROM reminder_alerts");
      await db.runAsync("DELETE FROM reminders");
      await db.runAsync(
        "DELETE FROM app_metadata WHERE key IN (?, ?, ?)",
        SYNC_OWNER_KEY,
        SYNC_CURSOR_KEY,
        LAST_SYNCED_KEY
      );
    });
  });
}

async function getPendingLocalReminders(): Promise<LocalSyncReminder[]> {
  const db = await getDatabase();
  const reminderRows = await db.getAllAsync<RawReminderRow>(
    `SELECT id, name, category, expiryDate, reminderDate, notificationId,
            updatedAt, deletedAt, syncState
     FROM reminders
     WHERE syncState IN ('pending', 'deleted')`
  );

  if (reminderRows.length === 0) return [];

  const alertRows = await db.getAllAsync<RawAlertRow>(
    `SELECT id, reminderId, type, offsetDays, scheduledDate, notificationId,
            enabled, updatedAt, deletedAt, syncState
     FROM reminder_alerts`
  );

  const alertsByReminder = new Map<string, RawAlertRow[]>();
  for (const alert of alertRows) {
    const list = alertsByReminder.get(alert.reminderId) ?? [];
    list.push(alert);
    alertsByReminder.set(alert.reminderId, list);
  }

  return reminderRows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    expiryDate: row.expiryDate,
    ...(row.reminderDate ? { reminderDate: row.reminderDate } : {}),
    ...(row.notificationId ? { notificationId: row.notificationId } : {}),
    updatedAt: row.updatedAt ?? undefined,
    deletedAt: row.deletedAt,
    syncState: row.syncState,
    alerts: (alertsByReminder.get(row.id) ?? []).map((alert) => ({
      id: alert.id,
      reminderId: alert.reminderId,
      type: alert.type,
      ...(alert.offsetDays !== null ? { offsetDays: alert.offsetDays } : {}),
      scheduledDate: alert.scheduledDate,
      ...(alert.notificationId ? { notificationId: alert.notificationId } : {}),
      enabled: alert.enabled === 1,
    })),
  }));
}

let activeSyncPromise: Promise<SyncResult> | null = null;

/**
 * Push pending local reminders/alerts to Supabase and pull remote changes.
 * On a fresh install/login (no cursor), automatically reschedules OS notifications.
 */
export async function syncReminders(
  userId: string,
  options: { rescheduleNotifications?: boolean } = {}
): Promise<SyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = runSync(userId, options).finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

async function runSync(
  userId: string,
  options: { rescheduleNotifications?: boolean }
): Promise<SyncResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error(
      "Cloud sync is not configured yet. Add your Supabase URL and anon key to mobile/.env."
    );
  }

  const db = await getDatabase();
  const previousOwner = await getMeta(SYNC_OWNER_KEY);
  if (previousOwner && previousOwner !== userId) {
    await clearLocalDataForSignOut();
  }

  await setSyncOwnerUserId(userId);
  const currentCursor = await getMeta(SYNC_CURSOR_KEY);
  const now = new Date().toISOString();

  // 1. Push pending local reminders & tombstones (skip non-UUID legacy IDs safely)
  const pendingAll = await getPendingLocalReminders();
  const pending = pendingAll.filter((reminder) => {
    const valid = UUID_PATTERN.test(reminder.id);
    if (!valid) {
      console.warn("Skipping reminder with non-UUID id during cloud sync.");
    }
    return valid;
  });
  let pushed = 0;

  if (pending.length > 0) {
    const reminderPayload = pending.map((reminder) =>
      toRemoteReminderRow(reminder, userId, now)
    );

    const { error: upsertReminderError } = await supabase
      .from("reminders")
      .upsert(reminderPayload, { onConflict: "id" });

    if (upsertReminderError) {
      throw new Error(upsertReminderError.message);
    }

    const alertPayload: RemoteReminderAlertRow[] = [];
    for (const reminder of pending) {
      const updatedAt = reminder.updatedAt ?? now;
      const deletedAt = reminder.deletedAt ?? null;
      for (const alert of reminder.alerts ?? []) {
        alertPayload.push(
          toRemoteAlertRow(alert, userId, updatedAt, deletedAt)
        );
      }
    }

    if (alertPayload.length > 0) {
      const { error: upsertAlertError } = await supabase
        .from("reminder_alerts")
        .upsert(alertPayload, { onConflict: "id" });

      if (upsertAlertError) {
        throw new Error(upsertAlertError.message);
      }
    }

    // Soft-delete any remote alerts removed during a local edit (prevents zombie alerts)
    for (const reminder of pending) {
      if (reminder.syncState === "deleted" || reminder.deletedAt) continue;

      const activeAlertIds = (reminder.alerts ?? []).map((alert) => alert.id);
      let pruneQuery = supabase
        .from("reminder_alerts")
        .update({ deleted_at: now, updated_at: now })
        .eq("user_id", userId)
        .eq("reminder_id", reminder.id)
        .is("deleted_at", null);

      if (activeAlertIds.length > 0) {
        pruneQuery = pruneQuery.not(
          "id",
          "in",
          `(${activeAlertIds.map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",")})`
        );
      }

      const { error: pruneError } = await pruneQuery;
      if (pruneError) {
        throw new Error(pruneError.message);
      }
    }

    // Mark pushed reminders synced (remove soft-deleted local tombstones)
    await withStorageLock(async () => {
      await db.withTransactionAsync(async () => {
        for (const reminder of pending) {
          if (reminder.syncState === "deleted" || reminder.deletedAt) {
            await db.runAsync("DELETE FROM reminders WHERE id = ?", reminder.id);
          } else {
            await db.runAsync(
              "UPDATE reminders SET syncState = 'synced' WHERE id = ?",
              reminder.id
            );
            await db.runAsync(
              "UPDATE reminder_alerts SET syncState = 'synced' WHERE reminderId = ?",
              reminder.id
            );
          }
        }
      });
    });

    pushed = pending.length;
  }

  // 2. Pull remote changes since cursor
  let reminderQuery = supabase
    .from("reminders")
    .select(
      "id, user_id, name, category, expiry_date, reminder_date, updated_at, deleted_at"
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: true });

  let alertQuery = supabase
    .from("reminder_alerts")
    .select(
      "id, reminder_id, user_id, type, offset_days, scheduled_date, enabled, updated_at, deleted_at"
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: true });

  if (currentCursor) {
    reminderQuery = reminderQuery.gt("updated_at", currentCursor);
    alertQuery = alertQuery.gt("updated_at", currentCursor);
  }

  const [
    { data: remoteReminders, error: pullReminderError },
    { data: remoteAlerts, error: pullAlertError },
  ] = await Promise.all([reminderQuery, alertQuery]);

  if (pullReminderError) {
    throw new Error(pullReminderError.message);
  }

  if (pullAlertError) {
    throw new Error(pullAlertError.message);
  }

  const reminderRows = (remoteReminders ?? []) as RemoteReminderRow[];
  const alertRows = (remoteAlerts ?? []) as RemoteReminderAlertRow[];

  const alertsByReminder = new Map<string, RemoteReminderAlertRow[]>();
  const activeReminderIds = reminderRows
    .filter((row) => !row.deleted_at)
    .map((row) => row.id);

  if (activeReminderIds.length > 0) {
    // Fetch the full active alert set for every updated reminder so
    // replacing local alerts never drops unchanged rows or keeps stale ones.
    const { data: fullActiveAlerts, error: fullActiveAlertsError } =
      await supabase
        .from("reminder_alerts")
        .select(
          "id, reminder_id, user_id, type, offset_days, scheduled_date, enabled, updated_at, deleted_at"
        )
        .eq("user_id", userId)
        .in("reminder_id", activeReminderIds)
        .is("deleted_at", null);

    if (fullActiveAlertsError) {
      throw new Error(fullActiveAlertsError.message);
    }

    for (const alert of (fullActiveAlerts ?? []) as RemoteReminderAlertRow[]) {
      const list = alertsByReminder.get(alert.reminder_id) ?? [];
      list.push(alert);
      alertsByReminder.set(alert.reminder_id, list);
    }
  }

  let pulled = 0;

  if (reminderRows.length > 0) {
    await withStorageLock(async () => {
      await db.withTransactionAsync(async () => {
        for (const remoteRow of reminderRows) {
          const localRow = await db.getFirstAsync<{
            updatedAt: string | null;
            notificationId: string | null;
          }>(
            "SELECT updatedAt, notificationId FROM reminders WHERE id = ?",
            remoteRow.id
          );

          if (
            localRow &&
            !shouldApplyRemoteRecord(localRow.updatedAt, remoteRow.updated_at)
          ) {
            continue;
          }

          if (remoteRow.deleted_at) {
            await db.runAsync("DELETE FROM reminders WHERE id = ?", remoteRow.id);
            pulled += 1;
            continue;
          }

          const mapped = fromRemoteReminderRows(
            remoteRow,
            alertsByReminder.get(remoteRow.id) ?? []
          );

          await db.runAsync(
            `INSERT OR REPLACE INTO reminders
             (id, name, category, expiryDate, reminderDate, notificationId,
              updatedAt, deletedAt, syncState)
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'synced')`,
            mapped.id,
            mapped.name,
            mapped.category,
            mapped.expiryDate,
            mapped.reminderDate ?? null,
            localRow?.notificationId ?? null,
            remoteRow.updated_at
          );

          await db.runAsync(
            "DELETE FROM reminder_alerts WHERE reminderId = ?",
            mapped.id
          );

          for (const alert of mapped.alerts ?? []) {
            await db.runAsync(
              `INSERT INTO reminder_alerts
               (id, reminderId, type, offsetDays, scheduledDate, notificationId,
                enabled, updatedAt, deletedAt, syncState)
               VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, 'synced')`,
              alert.id,
              mapped.id,
              alert.type,
              alert.offsetDays ?? null,
              alert.scheduledDate,
              alert.enabled ? 1 : 0,
              remoteRow.updated_at
            );
          }

          pulled += 1;
        }
      });
    });
  }

  const nextCursor = getNextSyncCursor(currentCursor, [
    ...reminderRows.map((row) => row.updated_at),
    ...alertRows.map((row) => row.updated_at),
  ]);
  const syncedAt = new Date().toISOString();

  if (nextCursor) {
    await setMeta(SYNC_CURSOR_KEY, nextCursor);
  }
  await setMeta(LAST_SYNCED_KEY, syncedAt);

  // Reschedule OS notifications on a fresh install/login pull
  if (
    (options.rescheduleNotifications || !currentCursor) &&
    pulled > 0
  ) {
    try {
      await clearReminderNotificationIds();
      await rescheduleEnabledReminderNotifications();
    } catch {
      console.warn("Synced reminders, but notifications could not be rescheduled.");
    }
  }

  return { pushed, pulled, syncedAt };
}
