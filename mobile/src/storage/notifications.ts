
import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  getExactAlarmPermissionsAsync,
  getPermissionsAsync,
  requestExactAlarmPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  SchedulableTriggerInputTypes,
} from "expo-notifications";
import { Platform } from "react-native";
import { parseStoredAlertDate } from "./backup-domain";
import { getAppPreferences } from "./preferences";
import {
  clearReminderNotificationIds,
  getReminders,
  saveReminderNotificationState,
  type ReminderAlert,
} from "./reminders";

const REMINDER_CHANNEL_ID = "expirybox-reminders";
const LEGACY_EN_NOTIFICATION_BODY = 'Your reminder "';
const LEGACY_HI_NOTIFICATION_BODY = 'आपका रिमाइंडर "';

function getPrivateReminderContent(language: "en" | "hi") {
  return language === "hi"
    ? {
        title: "ExpiryBox रिमाइंडर 🔔",
        body: "आपका एक रिमाइंडर जल्द आने वाला है।",
      }
    : {
        title: "ExpiryBox Reminder 🔔",
        body: "You have a reminder coming up.",
      };
}

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermission() {
  if (Platform.OS === "android") {
    await setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: "ExpiryBox reminders",
      importance: AndroidImportance.DEFAULT,
    });
  }

  const settings = await getPermissionsAsync();

  if (settings.status !== "granted") {
    const result = await requestPermissionsAsync();
    return result.status === "granted";
  }

  return true;
}

export async function requestExactAlarmPermission(): Promise<boolean> {
  if (Platform.OS !== "android") {
    return true;
  }

  const currentPermission = await getExactAlarmPermissionsAsync();

  if (currentPermission.granted) {
    return true;
  }

  const requestedPermission = await requestExactAlarmPermissionsAsync();
  return requestedPermission.granted;
}

/**
 * Schedule one individual alert for a reminder.
 * Each alert receives its own notification ID.
 */
export async function scheduleReminderAlertNotification(
  _name: string,
  alertDate: Date,
  reminderId: string,
  alertType: ReminderAlert["type"] = "preset"
): Promise<string | null> {
  if (
    !(alertDate instanceof Date) ||
    !Number.isFinite(alertDate.getTime()) ||
    alertDate.getTime() <= Date.now()
  ) {
    console.warn("Invalid or past alert date. Notification not scheduled.");
    return null;
  }

  const preferences = await getAppPreferences();

  if (!preferences.notificationsEnabled) {
    return null;
  }

  const hasPermission = await requestNotificationPermission();

  if (!hasPermission) {
    return null;
  }

  const exactAlarmPermissionGranted =
    Platform.OS !== "android" ||
    (await getExactAlarmPermissionsAsync()).granted;

  const notificationId = await scheduleNotificationAsync({
    content: {
      ...getPrivateReminderContent(preferences.language),
      data: {
        reminderId,
      },
    },
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: alertDate,
      ...(Platform.OS === "android"
        ? {
            channelId: REMINDER_CHANNEL_ID,
            ...(alertType === "custom" && exactAlarmPermissionGranted
              ? { delivery: "alarmClock" as const }
              : {}),
          }
        : {}),
    },
  });

  return notificationId;
}

export async function sanitizeScheduledReminderNotifications(): Promise<void> {
  const scheduled = await getAllScheduledNotificationsAsync();
  const legacyNotifications = scheduled.filter((notification) => {
    const body = notification.content.body;
    return (
      typeof notification.content.data?.reminderId === "string" &&
      typeof body === "string" &&
      (body.includes(LEGACY_EN_NOTIFICATION_BODY) ||
        body.includes(LEGACY_HI_NOTIFICATION_BODY))
    );
  });

  if (legacyNotifications.length === 0) return;

  const legacyIds = new Set(
    legacyNotifications.map((notification) => notification.identifier)
  );
  const reminders = await getReminders();
  const preferences = await getAppPreferences();
  const notificationsAllowed =
    preferences.notificationsEnabled &&
    (await getPermissionsAsync()).status === "granted";
  const exactAlarmAllowed =
    Platform.OS === "android" &&
    (await getExactAlarmPermissionsAsync()).granted;
  const legacyIdsHandled = new Set<string>();

  if (Platform.OS === "android" && notificationsAllowed) {
    await setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: "ExpiryBox reminders",
      importance: AndroidImportance.DEFAULT,
    });
  }

  for (const reminder of reminders) {
    let updated = false;
    const alerts: ReminderAlert[] = [];

    for (const alert of reminder.alerts ?? []) {
      if (!alert.notificationId || !legacyIds.has(alert.notificationId)) {
        alerts.push(alert);
        continue;
      }

      const oldId = alert.notificationId;
      legacyIdsHandled.add(oldId);
      let replacementId: string | undefined;

      try {
        await cancelScheduledNotificationAsync(oldId);
      } catch {
        console.warn("Unable to remove a reminder notification.");
        alerts.push(alert);
        continue;
      }

      const date = parseStoredAlertDate(alert.scheduledDate);
      if (
        notificationsAllowed &&
        alert.enabled &&
        date &&
        date.getTime() > Date.now()
      ) {
        try {
          replacementId = await scheduleNotificationAsync({
            content: {
              ...getPrivateReminderContent(preferences.language),
              data: { reminderId: reminder.id },
            },
            trigger: {
              type: SchedulableTriggerInputTypes.DATE,
              date,
              ...(Platform.OS === "android"
                ? {
                    channelId: REMINDER_CHANNEL_ID,
                    ...(alert.type === "custom" && exactAlarmAllowed
                      ? { delivery: "alarmClock" as const }
                      : {}),
                  }
                : {}),
            },
          });
        } catch {
          console.error("Unable to update a reminder notification.");
        }
      }

      updated = true;
      alerts.push({ ...alert, notificationId: replacementId });
    }

    if (!updated) continue;

    const firstEnabled = alerts.find((alert) => alert.enabled);
    const firstEnabledDate = firstEnabled
      ? parseStoredAlertDate(firstEnabled.scheduledDate)
      : undefined;
    await saveReminderNotificationState({
      ...reminder,
      reminderDate: firstEnabledDate
        ? formatReminderDateTime(firstEnabledDate)
        : undefined,
      notificationId: firstEnabled?.notificationId,
      alerts,
    });
  }

  for (const notification of legacyNotifications) {
    if (legacyIdsHandled.has(notification.identifier)) continue;

    try {
      await cancelScheduledNotificationAsync(notification.identifier);
    } catch {
      console.warn("Unable to remove an unlinked reminder notification.");
    }
  }
}

export async function cancelScheduledReminderNotifications(): Promise<void> {
  const scheduled = await getAllScheduledNotificationsAsync();
  const reminderNotificationIds = scheduled
    .filter((notification) => {
      const reminderId = notification.content.data?.reminderId;
      return typeof reminderId === "string" && reminderId.length > 0;
    })
    .map((notification) => notification.identifier);

  await Promise.all(
    reminderNotificationIds.map((id) =>
      cancelScheduledNotificationAsync(id)
    )
  );
}

export async function rescheduleEnabledReminderNotifications(): Promise<{
  scheduled: number;
  unavailable: number;
}> {
  const preferences = await getAppPreferences();

  if (!preferences.notificationsEnabled) {
    return { scheduled: 0, unavailable: 0 };
  }

  const reminders = await getReminders();
  const hasFutureEnabledAlerts = reminders.some((reminder) =>
    (reminder.alerts ?? []).some((alert) => {
      const alertDate = parseStoredAlertDate(alert.scheduledDate);
      return (
        alert.enabled &&
        alertDate !== undefined &&
        alertDate.getTime() > Date.now()
      );
    })
  );

  const permissionGranted = await requestNotificationPermission();

  if (!permissionGranted) {
    throw new Error("Notification permission is required to schedule alerts.");
  }

  if (hasFutureEnabledAlerts && Platform.OS === "android") {
    // Request exact alarm access when available, but still fall back to inexact alerts if denied.
    await requestExactAlarmPermission().catch(() => false);
  }

  await cancelScheduledReminderNotifications();
  await clearReminderNotificationIds();

  const newlyScheduledIds: string[] = [];
  let notificationsUnavailable = 0;

  try {
    for (const reminder of reminders) {
      const alerts = reminder.alerts ?? [];
      if (alerts.length === 0) continue;

      const updatedAlerts: ReminderAlert[] = [];

      for (const alert of alerts) {
        let notificationId: string | undefined;
        const alertDate = parseStoredAlertDate(alert.scheduledDate);

        if (
          alert.enabled &&
          alertDate &&
          alertDate.getTime() > Date.now()
        ) {
          try {
            notificationId = await scheduleReminderAlertNotification(
              reminder.name,
              alertDate,
              reminder.id,
              alert.type
            ) ?? undefined;
          } catch {
            console.error("Failed to schedule a reminder alert.");
          }

          if (!notificationId) {
            notificationsUnavailable += 1;
          } else {
            newlyScheduledIds.push(notificationId);
          }
        }

        updatedAlerts.push({ ...alert, notificationId });
      }

      const firstScheduled = updatedAlerts.find(
        (alert) => alert.enabled && alert.notificationId
      );
      const firstScheduledDate = firstScheduled
        ? parseStoredAlertDate(firstScheduled.scheduledDate)
        : undefined;

      await saveReminderNotificationState({
        ...reminder,
        reminderDate: firstScheduledDate
          ? formatReminderDateTime(firstScheduledDate)
          : undefined,
        notificationId: firstScheduled?.notificationId,
        alerts: updatedAlerts,
      });
    }
  } catch (error) {
    let cleanupIncomplete = false;

    try {
      const failedCancellations =
        await cancelReminderNotifications(newlyScheduledIds);
      cleanupIncomplete = failedCancellations.length > 0;
      await clearReminderNotificationIds();
    } catch {
      console.error("Notification reschedule cleanup failed.");
      cleanupIncomplete = true;
    }

    if (cleanupIncomplete) {
      const message =
        error instanceof Error ? error.message : "Notification rescheduling failed.";
      throw new Error(
        `${message} Cleanup of scheduled notifications was incomplete.`
      );
    }

    throw error;
  }

  return {
    scheduled: newlyScheduledIds.length,
    unavailable: notificationsUnavailable,
  };
}

function formatReminderDateTime(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Backward-compatible function for existing single-alert code.
 */
export async function scheduleReminderNotification(
  name: string,
  reminderDate: Date,
  reminderId?: string,
  alertType: ReminderAlert["type"] = "preset"
) {
  if (!reminderId) {
    console.warn("Reminder ID is required to schedule a notification.");
    return null;
  }

  return scheduleReminderAlertNotification(
    name,
    reminderDate,
    reminderId,
    alertType
  );
}

/**
 * Cancel one individual alert.
 */
export async function cancelReminderNotification(
  notificationId: string
) {
  if (!notificationId) return;

  await cancelScheduledNotificationAsync(notificationId);
}

/**
 * Cancel all notifications belonging to a reminder.
 */
export async function cancelReminderNotifications(
  notificationIds: (string | null | undefined)[]
): Promise<string[]> {
  const uniqueIds = [...new Set(notificationIds.filter(
    (id): id is string => Boolean(id)
  ))];

  const failedIds = await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        await cancelScheduledNotificationAsync(id);
        return null;
      } catch {
        console.warn("Could not cancel a reminder notification.");
        return id;
      }
    })
  );

  return failedIds.filter((id): id is string => id !== null);
}
