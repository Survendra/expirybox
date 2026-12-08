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
    await setNotificationChannelAsync(
      REMINDER_CHANNEL_ID,
      {
        name: "ExpiryBox reminders",
        importance: AndroidImportance.DEFAULT,
      }
    );
  }

  const settings = await getPermissionsAsync();

  if (settings.status !== "granted") {
    const result = await requestPermissionsAsync();

    return result.status === "granted";
  }

  return true;
}

export async function scheduleReminderNotification(
  name: string,
  reminderDate: Date,
  reminderId?: string

) {
  if (
    !(reminderDate instanceof Date) ||
    !Number.isFinite(reminderDate.getTime()) ||
    reminderDate.getTime() <= Date.now()
  ) {
    console.warn("Invalid or past reminder date. Notification not scheduled.");
    return null;
  }

  const hasPermission =
    await requestNotificationPermission();

  if (!hasPermission) {
    return null;
  }

  const notificationId = await scheduleNotificationAsync({
    
    content: {
      title: "ExpiryBox Reminder 🔔",
      body: "You have an upcoming expiry reminder. Open ExpiryBox to view details.",
      data: {
        reminderId,
      },
    },
    trigger: {
      type: SchedulableTriggerInputTypes.DATE,
      date: reminderDate,
      ...(Platform.OS === "android"
        ? { channelId: REMINDER_CHANNEL_ID }
        : {}),
    },
  });

  return notificationId;
}

export async function cancelReminderNotification(
  notificationId: string
) {
  await cancelScheduledNotificationAsync(notificationId);
}