
import * as LocalAuthentication from "expo-local-authentication";

export const BIOMETRIC_LOCK_KEY = "expirybox_biometric_enabled";

export type BiometricStatus = {
  hardwareAvailable: boolean;
  enrolled: boolean;
  deviceCredentialAvailable: boolean;
  supportedTypes: LocalAuthentication.AuthenticationType[];
  ready: boolean;
};

export async function getBiometricStatus(): Promise<BiometricStatus> {
  const hardwareAvailable =
    await LocalAuthentication.hasHardwareAsync();

  const enrolled =
    await LocalAuthentication.isEnrolledAsync();

  const supportedTypes =
    await LocalAuthentication.supportedAuthenticationTypesAsync();
  const enrolledLevel =
    await LocalAuthentication.getEnrolledLevelAsync();

  return {
    hardwareAvailable,
    enrolled,
    deviceCredentialAvailable:
      enrolledLevel === LocalAuthentication.SecurityLevel.SECRET,
    supportedTypes,
    ready: hardwareAvailable && enrolled,
  };
}

export async function authenticateBiometric(): Promise<boolean> {
  const status = await getBiometricStatus();

  if (!status.ready && !status.deviceCredentialAvailable) {
    return false;
  }

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: "Unlock ExpiryBox",
    cancelLabel: "Cancel",
    disableDeviceFallback: false,
    fallbackLabel: "Use Device Passcode",
    biometricsSecurityLevel: "strong",
  });

  return result.success;
}
