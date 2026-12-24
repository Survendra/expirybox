import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const RAW_SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? "";
const SUPABASE_URL = RAW_SUPABASE_URL
  .replace(/\/rest\/v1\/?$/i, "")
  .replace(/\/+$/, "");
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

const CHUNK_SIZE = 1800; // Stay safely under Android SecureStore ~2048-byte limit per key.
const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function sanitizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function countKey(baseKey: string): string {
  return `${baseKey}__chunks`;
}

function chunkKey(baseKey: string, index: number): string {
  return `${baseKey}__chunk_${index}`;
}

async function removeChunks(baseKey: string, count: number): Promise<void> {
  await Promise.all(
    Array.from({ length: count }, (_, index) =>
      SecureStore.deleteItemAsync(chunkKey(baseKey, index))
    )
  );
  await SecureStore.deleteItemAsync(countKey(baseKey));
}

const chunkedSecureStoreAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return typeof localStorage === "undefined"
        ? null
        : localStorage.getItem(key);
    }

    const baseKey = sanitizeKey(key);
    const countRaw = await SecureStore.getItemAsync(countKey(baseKey));

    if (!countRaw) {
      return SecureStore.getItemAsync(baseKey);
    }

    const count = Number.parseInt(countRaw, 10);
    if (!Number.isInteger(count) || count <= 0) {
      return null;
    }

    const parts: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const part = await SecureStore.getItemAsync(chunkKey(baseKey, index));
      if (part === null) {
        return null;
      }
      parts.push(part);
    }

    return parts.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(key, value);
      }
      return;
    }

    const baseKey = sanitizeKey(key);
    const previousCountRaw = await SecureStore.getItemAsync(countKey(baseKey));
    const previousCount = previousCountRaw
      ? Number.parseInt(previousCountRaw, 10)
      : 0;

    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(baseKey, value, SECURE_STORE_OPTIONS);
      if (previousCount > 0) {
        await removeChunks(baseKey, previousCount);
      }
      return;
    }

    const totalChunks = Math.ceil(value.length / CHUNK_SIZE);
    for (let index = 0; index < totalChunks; index += 1) {
      const slice = value.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
      await SecureStore.setItemAsync(
        chunkKey(baseKey, index),
        slice,
        SECURE_STORE_OPTIONS
      );
    }

    await SecureStore.setItemAsync(
      countKey(baseKey),
      String(totalChunks),
      SECURE_STORE_OPTIONS
    );
    await SecureStore.deleteItemAsync(baseKey);

    if (previousCount > totalChunks) {
      await Promise.all(
        Array.from({ length: previousCount - totalChunks }, (_, offset) =>
          SecureStore.deleteItemAsync(
            chunkKey(baseKey, totalChunks + offset)
          )
        )
      );
    }
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(key);
      }
      return;
    }

    const baseKey = sanitizeKey(key);
    const previousCountRaw = await SecureStore.getItemAsync(countKey(baseKey));
    const previousCount = previousCountRaw
      ? Number.parseInt(previousCountRaw, 10)
      : 0;

    await SecureStore.deleteItemAsync(baseKey);
    if (previousCount > 0) {
      await removeChunks(baseKey, previousCount);
    }
  },
};

export const isSupabaseConfigured =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_ANON_KEY) &&
  /^https?:\/\//i.test(SUPABASE_URL) &&
  !SUPABASE_URL.includes("YOUR_PROJECT_REF");

let supabaseClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }

  if (!supabaseClient) {
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: chunkedSecureStoreAdapter,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }

  return supabaseClient;
}
