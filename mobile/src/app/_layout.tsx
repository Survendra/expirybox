import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  DeviceEventEmitter,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';

import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
  Stack,
  router as imperativeRouter,
  type ErrorBoundaryProps,
  useRouter,
  useRootNavigationState,
} from 'expo-router';

import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppPreferencesProvider } from '@/components/app-preferences-provider';

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync();
}

const BIOMETRIC_LOCK_KEY = 'expirybox_biometric_enabled';
const BACKGROUND_LOCK_TIMEOUT = 30 * 1000;

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const navigationState = useRootNavigationState();

  const [securityReady, setSecurityReady] = useState(Platform.OS === 'web');

  const biometricEnabled = useRef(false);
  const securityReadyRef = useRef(false);
  const backgroundTime = useRef<number | null>(null);
  const hasCheckedSecurity = useRef(false);
  const pendingReminderId = useRef<string | null>(null);
  const handledResponseIds = useRef(new Set<string>());

  const openReminder = useCallback((reminderId: string) => {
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
  }, [router]);

  // Check saved biometric preference when navigation is ready.
  useEffect(() => {
    if (!navigationState?.key || hasCheckedSecurity.current) {
      return;
    }

    hasCheckedSecurity.current = true;

    if (Platform.OS === 'web') {
      securityReadyRef.current = true;
      return;
    }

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
        biometricEnabled.current = true;
        router.replace('/lock');
      } finally {
        securityReadyRef.current = true;
        setSecurityReady(true);
      }
    }

    initializeSecurity();
  }, [navigationState?.key, router]);

  useEffect(() => {
    if (!securityReady) return;

    if (Platform.OS !== 'web') {
      SplashScreen.hideAsync().catch((error) => {
        console.warn('Unable to hide native splash screen:', error);
      });
    }
  }, [securityReady]);

  // Handle notification taps, including when the app was closed.
  useEffect(() => {
    if (Platform.OS === 'web') return;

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
  }, [openReminder]);

  // Process a notification tap received before security initialization finished.
  useEffect(() => {
    if (!securityReady) return;

    const reminderId = pendingReminderId.current;

    if (reminderId) {
      pendingReminderId.current = null;
      openReminder(reminderId);
    }
  }, [openReminder, securityReady]);

  // Listen for biometric setting changes from Settings.
  useEffect(() => {
    if (Platform.OS === 'web') return;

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
    if (Platform.OS === 'web') return;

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

  return (
    <AppPreferencesProvider>
      <ThemeProvider
        value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}
      >
        {(securityReady || Platform.OS === 'web') && (
          <AnimatedSplashOverlay />
        )}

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

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error('Unhandled screen error:', error);
  }, [error]);

  return (
    <View style={errorStyles.container}>
      <Text style={errorStyles.title}>Something went wrong</Text>
      <Text style={errorStyles.message}>
        This screen could not be displayed. Try again or return to your reminders.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={errorStyles.button}
      >
        <Text style={errorStyles.buttonText}>Try again</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => imperativeRouter.replace('/')}
        style={errorStyles.secondaryButton}
      >
        <Text style={errorStyles.secondaryButtonText}>Go to reminders</Text>
      </Pressable>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: '#F7F8FA',
  },
  title: {
    color: '#111111',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  message: {
    color: '#626675',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  button: {
    marginTop: 8,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: '#25105C',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  secondaryButton: {
    padding: 10,
  },
  secondaryButtonText: {
    color: '#25105C',
    fontWeight: '600',
  },
});
