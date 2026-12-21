import { File as ExpoFile, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as Crypto from "expo-crypto";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import {
  getReminders,
  mergeReminders,
} from "./reminders";
import {
  MAX_BACKUP_JSON_LENGTH,
  createBackupData,
  parseBackupJson,
  restoreNewReminders,
  type RestoreSummary,
} from "./backup-domain";
import {
  cancelReminderNotification,
  requestExactAlarmPermission,
  requestNotificationPermission,
  scheduleReminderAlertNotification,
} from "./notifications";

type ExportBackupResult = {
  filename: string;
  savedDirectly: boolean;
};

export type RestoreBackupResult = RestoreSummary & {
  cancelled: boolean;
};

function downloadBackupInBrowser(filename: string, content: string): void {
  if (typeof document === "undefined") {
    throw new Error("File downloads are not available in this environment.");
  }

  const url = URL.createObjectURL(
    new Blob([content], { type: "application/json" })
  );
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function exportBackup(): Promise<ExportBackupResult> {
  const reminders = await getReminders();
  const backup = createBackupData(reminders, new Date().toISOString());
  const filename =
    `ExpiryBox_Backup_${new Date().toISOString().replace(/[:.]/g, "-")}_${Crypto.randomUUID()}.json`;
  const content = JSON.stringify(backup, null, 2);

  if (Platform.OS === "web") {
    downloadBackupInBrowser(filename, content);
    return { filename, savedDirectly: true };
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("File sharing is not available on this device.");
  }

  const file = new ExpoFile(Paths.cache, filename);
  let created = false;

  try {
    file.create();
    created = true;
    await file.write(content);
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/json",
      dialogTitle: "Export ExpiryBox Backup",
    });

    return { filename, savedDirectly: false };
  } finally {
    if (created && file.exists) {
      file.delete();
    }
  }
}

export async function restoreBackup(): Promise<RestoreBackupResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "text/plain"],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled) {
    return {
      imported: 0,
      skipped: 0,
      cancelled: true,
      notificationsScheduled: 0,
      notificationsUnavailable: 0,
      notificationsSkippedPast: 0,
      notificationCleanupFailed: 0,
    };
  }

  const asset = result.assets[0];

  if (!asset) {
    throw new Error("The selected backup file could not be read.");
  }

  const selectedFile = asset.file ? null : new ExpoFile(asset.uri);
  const cachedCopy =
    !asset.file && asset.uri.startsWith(Paths.cache.uri)
      ? selectedFile
      : null;

  try {
    const fileSize = asset.file?.size ?? selectedFile?.size ?? asset.size;
    if (
      typeof fileSize !== "number" ||
      !Number.isFinite(fileSize) ||
      fileSize < 0
    ) {
      throw new Error("The selected backup file size could not be verified.");
    }

    if (fileSize > MAX_BACKUP_JSON_LENGTH) {
      throw new Error("The selected backup file is too large.");
    }

    const content = asset.file
      ? await asset.file.text()
      : await new ExpoFile(asset.uri).text();
    const backup = parseBackupJson(content);
    const existingReminders = await getReminders();
    const summary = await restoreNewReminders(
      backup.reminders,
      existingReminders,
      {
        requestPermission: async () => {
          const notificationPermissionGranted =
            await requestNotificationPermission();

          if (!notificationPermissionGranted) {
            return false;
          }

          // Best-effort exact alarm request; scheduling gracefully falls back to inexact alerts.
          await requestExactAlarmPermission().catch(() => false);
          return true;
        },
        schedule: (name, date, reminderId, alertType) => {
          if (!reminderId) {
            throw new Error("Reminder ID is required to schedule a notification.");
          }

          return scheduleReminderAlertNotification(
            name,
            date,
            reminderId,
            alertType
          );
        },
        cancel: cancelReminderNotification,
        merge: mergeReminders,
      }
    );

    return { ...summary, cancelled: false };
  } finally {
    if (cachedCopy?.exists) {
      cachedCopy.delete();
    }
  }
}
