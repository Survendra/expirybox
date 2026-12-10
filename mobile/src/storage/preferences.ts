import AsyncStorage from "@react-native-async-storage/async-storage";

export type AppPreferences = {
  appearance: "system" | "light" | "dark";
  notificationsEnabled: boolean;
  defaultAlertOffsets: number[];
  language: "en" | "hi";
};

export const APP_PREFERENCES_KEY = "@expirybox_app_preferences_v1";
const DEFAULT_PREFERENCES: AppPreferences = {
  appearance: "system",
  notificationsEnabled: true,
  defaultAlertOffsets: [],
  language: "en",
};
const VALID_ALERT_OFFSETS = [30, 14, 7, 1];

export async function getAppPreferences(): Promise<AppPreferences> {
  const stored = await AsyncStorage.getItem(APP_PREFERENCES_KEY);

  if (!stored) {
    return { ...DEFAULT_PREFERENCES };
  }

  let value: unknown;

  try {
    value = JSON.parse(stored);
  } catch (error) {
    throw new Error("Saved app preferences are corrupted.", { cause: error });
  }

  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new Error("Saved app preferences are invalid.");
  }

  const preferences = value as Partial<AppPreferences>;
  const appearance =
    preferences.appearance === "light" ||
    preferences.appearance === "dark"
      ? preferences.appearance
      : "system";
  const language = preferences.language === "hi" ? "hi" : "en";
  const defaultAlertOffsets = Array.isArray(
    preferences.defaultAlertOffsets
  )
    ? [...new Set(
        preferences.defaultAlertOffsets.filter(
          (offset): offset is number =>
            typeof offset === "number" &&
            VALID_ALERT_OFFSETS.includes(offset)
        )
      )]
    : [];

  return {
    appearance,
    notificationsEnabled:
      typeof preferences.notificationsEnabled === "boolean"
        ? preferences.notificationsEnabled
        : true,
    defaultAlertOffsets,
    language,
  };
}

export async function saveAppPreferences(
  preferences: AppPreferences
): Promise<void> {
  await AsyncStorage.setItem(
    APP_PREFERENCES_KEY,
    JSON.stringify(preferences)
  );
}

export { VALID_ALERT_OFFSETS };
