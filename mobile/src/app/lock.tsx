import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  DeviceEventEmitter,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import {
  AppPressable as Pressable,
  AppSafeAreaView as SafeAreaView,
  AppText as Text,
} from "@/components/app-primitives";
import { Stack, router, useLocalSearchParams } from "expo-router";
import {
  authenticateBiometric,
  getBiometricStatus,
} from "../storage/biometric";

export default function LockScreen() {
  const { reminderId } = useLocalSearchParams<{
    reminderId?: string;
  }>();

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(
    "Authenticate to access your reminders."
  );
  const [available, setAvailable] = useState(false);
  const lastAuthStatusRef = useRef<"biometric" | "passcode" | "none" | null>(
    null
  );

  const refreshAvailability = useCallback(
    async (
      isActive: () => boolean = () => true,
      onlyUpdateOnChange = false
    ) => {
      try {
        const status = await getBiometricStatus();
        if (!isActive()) return;

        const authStatus = status.ready
          ? "biometric"
          : status.deviceCredentialAvailable
            ? "passcode"
            : "none";
        const statusChanged = lastAuthStatusRef.current !== authStatus;
        lastAuthStatusRef.current = authStatus;

        setAvailable(authStatus !== "none");

        if (onlyUpdateOnChange && !statusChanged) {
          return;
        }

        if (authStatus === "biometric") {
          setMessage("Authenticate to access your reminders.");
        } else if (authStatus === "passcode") {
          setMessage(
            "Biometrics are unavailable. Use your device passcode to unlock ExpiryBox."
          );
        } else {
          setMessage(
            "Set up biometrics or a device passcode in your device settings, then try again."
          );
        }
      } catch {
        if (!isActive()) return;
        console.error("Unable to check biometric availability.");
        lastAuthStatusRef.current = null;
        setAvailable(false);
        setMessage("Unable to check biometric availability.");
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    void refreshAvailability(() => active, false);

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void refreshAvailability(() => active, true);
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [refreshAvailability]);

  async function handleUnlock() {
    if (!available || loading) return;

    try {
      setLoading(true);
      setMessage("Waiting for authentication...");

      const authenticated = await authenticateBiometric();

      if (authenticated) {
        DeviceEventEmitter.emit("biometric-unlocked");

        if (reminderId) {
          router.replace({
            pathname: "/reminder/[id]",
            params: { id: reminderId },
          });
        } else {
          router.replace("/");
        }
      } else {
        setMessage("Authentication failed. Please try again.");
      }
    } catch {
      setMessage("Authentication could not be completed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <Stack.Screen
        options={{
          headerShown: false,
          gestureEnabled: false,
        }}
      />

      <Text style={styles.icon} accessible={false}>🔒</Text>
      <Text style={styles.title}>ExpiryBox is Locked</Text>
      <Text style={styles.description}>{message}</Text>

      <Pressable
        style={[
          styles.button,
          (!available || loading) && styles.disabled,
        ]}
        disabled={!available || loading}
        accessibilityLabel="Unlock with biometrics"
        accessibilityState={{ busy: loading, disabled: !available || loading }}
        onPress={handleUnlock}
      >
        {loading ? (
          <ActivityIndicator
            color="#FFFFFF"
            accessibilityRole="progressbar"
            accessibilityLabel="Authenticating"
            accessibilityState={{ busy: true }}
          />
        ) : (
          <Text style={styles.buttonText}>
            Unlock with Biometrics
          </Text>
        )}
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  icon: {
    fontSize: 58,
    marginBottom: 20,
  },
  title: {
    fontSize: 25,
    fontWeight: "700",
    color: "#172033",
    marginBottom: 12,
  },
  description: {
    fontSize: 15,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 23,
    marginBottom: 28,
  },
  button: {
    backgroundColor: "#208AEF",
    paddingVertical: 16,
    paddingHorizontal: 26,
    borderRadius: 12,
    width: "100%",
    alignItems: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
});