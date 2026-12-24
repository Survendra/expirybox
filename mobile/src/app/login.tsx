import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from "react-native";
import { router, type Href } from "expo-router";
import { useAuth } from "@/components/auth-provider";
import {
  AppAlert as Alert,
  AppPressable as Pressable,
  AppSafeAreaView as SafeAreaView,
  AppScreenHeader,
  AppScrollView as ScrollView,
  AppText as Text,
  AppTextInput as TextInput,
  AppView as View,
} from "@/components/app-primitives";

export default function LoginScreen() {
  const { configured, signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleLogin = async () => {
    if (submitting) return;

    if (!email.trim() || !password) {
      Alert.alert(
        "Missing details",
        "Please enter both your email address and password."
      );
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      Alert.alert(
        "Signed in",
        "Your reminders are syncing with your account.",
        [{ text: "OK", onPress: () => router.replace("/") }]
      );
    } catch (error) {
      Alert.alert(
        "Sign in failed",
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please check your credentials and try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <AppScreenHeader title="Sign In" onBack={handleBack} />

          <Text style={styles.subtitle}>
            Sign in to keep your reminders safely backed up across reinstalls
            and devices.
          </Text>

          {!configured && (
            <View style={styles.noticeCard}>
              <Text style={styles.noticeTitle}>Cloud setup required</Text>
              <Text style={styles.noticeText}>
                Add your Supabase URL and anon key to mobile/.env to enable
                cloud login and sync.
              </Text>
            </View>
          )}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            accessibilityLabel="Email address"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            editable={!submitting}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter your password"
            accessibilityLabel="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            editable={!submitting}
          />

          <Pressable
            style={styles.forgotLink}
            onPress={() => router.push("/forgot-password" as Href)}
            disabled={submitting}
          >
            <Text style={styles.linkText}>Forgot password?</Text>
          </Pressable>

          <Pressable
            style={[
              styles.primaryButton,
              (submitting || !configured) && styles.disabled,
            ]}
            onPress={() => void handleLogin()}
            disabled={submitting || !configured}
            accessibilityState={{ busy: submitting, disabled: submitting || !configured }}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Sign In</Text>
            )}
          </Pressable>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to ExpiryBox?</Text>
            <Pressable
              onPress={() => router.replace("/signup" as Href)}
              disabled={submitting}
            >
              <Text style={styles.linkText}>Create account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#F7F8FA" },
  container: { flex: 1, backgroundColor: "#F7F8FA" },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  subtitle: {
    fontSize: 15,
    color: "#666666",
    lineHeight: 22,
    marginBottom: 20,
  },
  noticeCard: {
    backgroundColor: "#FFF4E5",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E2E5E9",
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#D97706",
    marginBottom: 4,
  },
  noticeText: {
    fontSize: 13,
    color: "#555555",
    lineHeight: 19,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#222222",
    marginTop: 14,
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4E4E4",
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 14,
    fontSize: 15,
  },
  forgotLink: {
    alignSelf: "flex-end",
    marginTop: 10,
    paddingVertical: 6,
  },
  primaryButton: {
    backgroundColor: "#111111",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 22,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  disabled: { opacity: 0.5 },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: 22,
  },
  footerText: { color: "#666666", fontSize: 14 },
  linkText: { color: "#208AEF", fontSize: 14, fontWeight: "600" },
});
