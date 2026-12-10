import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  DeviceEventEmitter,
  useColorScheme,
} from 'react-native';

import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
  Stack,
  useRouter,
  useRootNavigationState,
} from 'expo-router';

import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppPreferencesProvider } from '@/components/app-preferences-provider';

SplashScreen.preventAutoHideAsync();

const BIOMETRIC_LOCK_KEY = 'expirybox_biometric_enabled';
const BACKGROUND_LOCK_TIMEOUT = 30 * 1000;

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  const [securityReady, setSecurityReady] = useState(false);

  const biometricEnabled = useRef(false);
  const securityReadyRef = useRef(false);
  const backgroundTime = useRef<number | null>(null);
  const hasCheckedSecurity = useRef(false);
  const pendingReminderId = useRef<string | null>(null);
  const handledResponseIds = useRef(new Set<string>());

  function openReminder(reminderId: string) {
    if (biometricEnabled.current) {
      router.replace({
        pathname: '/lock',
        params: { reminderId },
      });
    } else {
      router.replace({
        pathname: '/reminder/[id]',
        params: { id: reminderId },
      });
    }
  }

  // Check saved biometric preference when navigation is ready.
  useEffect(() => {
    if (!navigationState?.key || hasCheckedSecurity.current) {
      return;
    }

    hasCheckedSecurity.current = true;

    async function initializeSecurity() {
      try {
        const savedSetting = await SecureStore.getItemAsync(
          BIOMETRIC_LOCK_KEY
        );

        const enabled = savedSetting === 'true';
        biometricEnabled.current = enabled;

        if (enabled) {
          router.replace('/lock');
        }
      } catch (error) {
        console.error('Unable to load biometric setting:', error);
      } finally {
        securityReadyRef.current = true;
        setSecurityReady(true);
      }
    }

    initializeSecurity();
  }, [navigationState?.key, router]);

  // Handle notification taps, including when the app was closed.
  useEffect(() => {
    async function handleNotificationResponse(
      response: Notifications.NotificationResponse | null
    ) {
      if (!response) return;

      const responseId = response.notification.request.identifier;

      if (handledResponseIds.current.has(responseId)) {
        return;
      }

      const reminderId =
        response.notification.request.content.data?.reminderId;

      if (typeof reminderId !== 'string' || !reminderId) {
        return;
      }

      handledResponseIds.current.add(responseId);
      pendingReminderId.current = reminderId;

      if (securityReadyRef.current) {
        pendingReminderId.current = null;
        openReminder(reminderId);
      }

      try {
        await Notifications.clearLastNotificationResponseAsync();
      } catch (error) {
        console.warn('Unable to clear notification response:', error);
      }
    }

    const subscription =
      Notifications.addNotificationResponseReceivedListener(
        (response) => {
          void handleNotificationResponse(response);
        }
      );

    Notifications.getLastNotificationResponseAsync()
      .then(handleNotificationResponse)
      .catch((error) => {
        console.warn('Unable to read last notification response:', error);
      });

    return () => subscription.remove();
  }, []);

  // Process a notification tap received before security initialization finished.
  useEffect(() => {
    if (!securityReady) return;

    const reminderId = pendingReminderId.current;

    if (reminderId) {
      pendingReminderId.current = null;
      openReminder(reminderId);
    }
  }, [securityReady]);

  // Listen for biometric setting changes from Settings.
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'biometric-setting-changed',
      (enabled: boolean) => {
        biometricEnabled.current = enabled;

        if (!enabled) {
          backgroundTime.current = null;
        }
      }
    );

    return () => subscription.remove();
  }, []);

  // Lock after the app remains in the background for 30 seconds.
  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState) => {
        if (
          nextState === 'background' ||
          nextState === 'inactive'
        ) {
          if (
            biometricEnabled.current &&
            backgroundTime.current === null
          ) {
            backgroundTime.current = Date.now();
          }
        }

        if (nextState === 'active') {
          const previousBackgroundTime = backgroundTime.current;
          backgroundTime.current = null;

          if (
            biometricEnabled.current &&
            previousBackgroundTime !== null &&
            Date.now() - previousBackgroundTime >=
              BACKGROUND_LOCK_TIMEOUT
          ) {
            router.replace('/lock');
          }
        }
      }
    );

    return () => subscription.remove();
  }, [router]);

  if (!securityReady) {
    return null;
  }

  return (
    <AppPreferencesProvider>
      <ThemeProvider
        value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}
      >
        <AnimatedSplashOverlay />

        <Stack>
          <Stack.Screen
            name="lock"
            options={{
              headerShown: false,
              gestureEnabled: false,
            }}
          />

          <Stack.Screen
            name="(tabs)"
            options={{ headerShown: false }}
          />

          <Stack.Screen
            name="add-reminder"
            options={{
              headerShown: false,
              presentation: 'card',
            }}
          />

          <Stack.Screen
            name="edit-reminder"
            options={{
              headerShown: false,
            }}
          />

          <Stack.Screen
            name="all-reminders"
            options={{
              headerShown: false,
            }}
          />

          <Stack.Screen
            name="reminder/[id]"
            options={{
              headerShown: false,
            }}
          />
        </Stack>
      </ThemeProvider>
    </AppPreferencesProvider>
  );
}