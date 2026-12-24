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
} from "@/components/app-primitives";

export default function ForgotPasswordScreen() {
  const { configured, resetPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/login" as Href);
    }
  };

  const handleReset = async () => {
    if (submitting) return;

    if (!email.trim()) {
      Alert.alert("Missing email", "Please enter your email address.");
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(email);
      Alert.alert(
        "Reset email sent",
        "Check your inbox for a password reset link.",
        [{ text: "OK", onPress: handleBack }]
      );
    } catch (error) {
      Alert.alert(
        "Reset failed",
        error instanceof Error
          ? error.message
          : "Unable to send password reset email. Please try again."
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
          <AppScreenHeader title="Reset Password" onBack={handleBack} />

          <Text style={styles.subtitle}>
            Enter your account email and we will send you a link to reset your
            password.
          </Text>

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

          <Pressable
            style={[
              styles.primaryButton,
              (submitting || !configured) && styles.disabled,
            ]}
            onPress={() => void handleReset()}
            disabled={submitting || !configured}
            accessibilityState={{ busy: submitting, disabled: submitting || !configured }}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Send Reset Link</Text>
            )}
          </Pressable>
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
  primaryButton: {
    backgroundColor: "#111111",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 26,
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "600",
  },
  disabled: { opacity: 0.5 },
});
