
import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
  SchedulableTriggerInputTypes,
} from "expo-notifications";
import { Platform } from "react-native";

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

/**
 * Schedule one individual alert for a reminder.
 * Each alert receives its own notification ID.
 */
export async function scheduleReminderAlertNotification(
  name: string,
  alertDate: Date,
  reminderId: string
): Promise<string | null> {
  if (
    !(alertDate instanceof Date) ||
    !Number.isFinite(alertDate.getTime()) ||
    alertDate.getTime() <= Date.now()
  ) {
    console.warn("Invalid or past alert date. Notification not scheduled.");
    return null;
  }

  const hasPermission = await requestNotificationPermission();

  if (!hasPermission) {
    return null;
  }

  const notificationId = await scheduleNotificationAsync({
    content: {
      title: "ExpiryBox Reminder 🔔",
      body: `Your reminder "${name}" is coming up.`,
      data: {
        reminderId,
      },
    },
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: alertDate,
      ...(Platform.OS === "android"
        ? { channelId: REMINDER_CHANNEL_ID }
        : {}),
    },
  });

  return notificationId;
}

/**
 * Backward-compatible function for existing single-alert code.
 */
export async function scheduleReminderNotification(
  name: string,
  reminderDate: Date,
  reminderId?: string
) {
  if (!reminderId) {
    console.warn("Reminder ID is required to schedule a notification.");
    return null;
  }

  return scheduleReminderAlertNotification(
    name,
    reminderDate,
    reminderId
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
) {
  const uniqueIds = [...new Set(notificationIds.filter(
    (id): id is string => Boolean(id)
  ))];

  await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        await cancelScheduledNotificationAsync(id);
      } catch (error) {
        console.warn(`Could not cancel notification ${id}:`, error);
      }
    })
  );
}
