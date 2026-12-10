import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { Appearance } from "react-native";
import {
  APP_PREFERENCES_KEY,
  getAppPreferences,
  saveAppPreferences,
  type AppPreferences,
} from "@/storage/preferences";
import { setActiveLanguage } from "@/constants/translations";

type AppPreferencesContextValue = {
  preferences: AppPreferences;
  loading: boolean;
  updatePreferences: (update: Partial<AppPreferences>) => Promise<void>;
};

const defaultPreferences: AppPreferences = {
  appearance: "system",
  notificationsEnabled: true,
  defaultAlertOffsets: [],
  language: "en",
};
const AppPreferencesContext =
  createContext<AppPreferencesContextValue | null>(null);

export function AppPreferencesProvider({
  children,
}: PropsWithChildren) {
  const [preferences, setPreferences] =
    useState<AppPreferences>(defaultPreferences);
  const [loading, setLoading] = useState(true);
  const preferencesRef = useRef(defaultPreferences);
  const updateQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;

    getAppPreferences()
      .then((savedPreferences) => {
        if (!active) return;

        setPreferences(savedPreferences);
        preferencesRef.current = savedPreferences;
        setActiveLanguage(savedPreferences.language);
        Appearance.setColorScheme(
          savedPreferences.appearance === "system"
            ? "auto"
            : savedPreferences.appearance
        );
      })
      .catch(async (error) => {
        console.error("Failed to load app preferences:", error);
        setActiveLanguage("en");
        Appearance.setColorScheme("auto");

        try {
          await AsyncStorage.removeItem(APP_PREFERENCES_KEY);
        } catch (removeError) {
          console.error(
            "Failed to reset corrupted app preferences:",
            removeError
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const updatePreferences = useCallback(
    (update: Partial<AppPreferences>) => {
      const operation = updateQueueRef.current.then(async () => {
        const current = preferencesRef.current;
        const nextPreferences = {
          ...current,
          ...update,
          defaultAlertOffsets:
            update.defaultAlertOffsets ?? current.defaultAlertOffsets,
        };

        await saveAppPreferences(nextPreferences);
        preferencesRef.current = nextPreferences;
        setPreferences(nextPreferences);

        if (update.language) setActiveLanguage(update.language);

        if (update.appearance) {
          Appearance.setColorScheme(
            update.appearance === "system" ? "auto" : update.appearance
          );
        }
      });

      updateQueueRef.current = operation.then(
        () => undefined,
        () => undefined
      );

      return operation;
    },
    []
  );

  const value = useMemo(
    () => ({ preferences, loading, updatePreferences }),
    [preferences, loading, updatePreferences]
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      {loading ? null : children}
    </AppPreferencesContext.Provider>
  );
}

export function useAppPreferences(): AppPreferencesContextValue {
  const context = useContext(AppPreferencesContext);

  if (!context) {
    throw new Error(
      "useAppPreferences must be used within AppPreferencesProvider."
    );
  }

  return context;
}
