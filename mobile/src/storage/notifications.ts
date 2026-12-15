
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
import { getAppPreferences } from "./preferences";
import {
  clearReminderNotificationIds,
  getReminders,
  updateReminder,
  type ReminderAlert,
} from "./reminders";

const REMINDER_CHANNEL_ID = "expirybox-reminders";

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
  name: string,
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
    await requestExactAlarmPermission();

  if (!exactAlarmPermissionGranted) {
    return null;
  }

  const notificationId = await scheduleNotificationAsync({
    content: {
      title: preferences.language === "hi"
        ? "ExpiryBox रिमाइंडर 🔔"
        : "ExpiryBox Reminder 🔔",
      body: preferences.language === "hi"
        ? `आपका रिमाइंडर "${name}" जल्द आने वाला है।`
        : `Your reminder "${name}" is coming up.`,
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
            ...(alertType === "custom"
              ? { delivery: "alarmClock" as const }
              : {}),
          }
        : {}),
    },
  });

  return notificationId;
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
      const alertDate = new Date(alert.scheduledDate);
      return (
        alert.enabled &&
        Number.isFinite(alertDate.getTime()) &&
        alertDate.getTime() > Date.now()
      );
    })
  );

  const permissionGranted = await requestNotificationPermission();

  if (!permissionGranted) {
    throw new Error("Notification permission is required to schedule alerts.");
  }

  if (hasFutureEnabledAlerts) {
    const exactAlarmPermissionGranted =
      await requestExactAlarmPermission();

    if (!exactAlarmPermissionGranted) {
      throw new Error(
        "Allow exact alarm access in Android settings to schedule alerts at the selected time."
      );
    }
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
        const alertDate = new Date(alert.scheduledDate);

        if (
          alert.enabled &&
          Number.isFinite(alertDate.getTime()) &&
          alertDate.getTime() > Date.now()
        ) {
          try {
            notificationId = await scheduleReminderAlertNotification(
              reminder.name,
              alertDate,
              reminder.id,
              alert.type
            ) ?? undefined;
          } catch (error) {
            console.error(
              `Failed to schedule alert "${alert.id}" for reminder "${reminder.id}":`,
              error
            );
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

      await updateReminder({
        ...reminder,
        reminderDate: firstScheduled
          ? formatReminderDateTime(
              new Date(firstScheduled.scheduledDate)
            )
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
    } catch (cleanupError) {
      console.error("Notification reschedule cleanup failed:", cleanupError);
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
      } catch (error) {
        console.warn(`Could not cancel notification ${id}:`, error);
        return id;
      }
    })
  );

  return failedIds.filter((id): id is string => id !== null);
}
