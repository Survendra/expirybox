
import * as LocalAuthentication from "expo-local-authentication";

export type BiometricStatus = {
  hardwareAvailable: boolean;
  enrolled: boolean;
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

  return {
    hardwareAvailable,
    enrolled,
    supportedTypes,
    ready: hardwareAvailable && enrolled,
  };
}

export async function authenticateBiometric(): Promise<boolean> {
  const status = await getBiometricStatus();

  if (!status.ready) {
    return false;
  }

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: "Unlock ExpiryBox",
    cancelLabel: "Cancel",
    disableDeviceFallback: true,
    biometricsSecurityLevel: "strong",
  });

  return result.success;
}
