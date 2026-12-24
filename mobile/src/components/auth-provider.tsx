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
import { AppState } from "react-native";
import * as Linking from "expo-linking";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  clearLocalDataForSignOut,
  getLastSyncedAt,
  hasUnsyncedLocalChanges,
  syncReminders,
  type SyncResult,
} from "@/storage/sync";

type AuthContextValue = {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  syncing: boolean;
  lastSyncedAt: string | null;
  syncNow: (options?: { rescheduleNotifications?: boolean }) => Promise<SyncResult | null>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  hasPendingLocalChanges: () => Promise<boolean>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  const syncNow = useCallback(
    async (
      options: { rescheduleNotifications?: boolean } = {}
    ): Promise<SyncResult | null> => {
      const currentUserId = userIdRef.current;
      if (!isSupabaseConfigured || !currentUserId) {
        return null;
      }

      setSyncing(true);
      try {
        const result = await syncReminders(currentUserId, options);
        setLastSyncedAt(result.syncedAt);
        return result;
      } finally {
        setSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;

        setSession(data.session);
        userIdRef.current = data.session?.user.id ?? null;

        const savedSyncedAt = await getLastSyncedAt().catch(() => null);
        if (active) {
          setLastSyncedAt(savedSyncedAt);
        }
      })
      .catch(() => {
        console.error("Unable to restore authentication session.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return;
        setSession(nextSession);
        userIdRef.current = nextSession?.user.id ?? null;
      }
    );

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  // Automatically sync when returning to the foreground while signed in.
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && userIdRef.current) {
        void syncNow().catch(() => {
          console.warn("Background reminder sync failed.");
        });
      }
    });

    return () => subscription.remove();
  }, [syncNow]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        throw new Error(
          "Cloud accounts are not configured yet. Add your Supabase keys to mobile/.env."
        );
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        throw new Error(error.message);
      }

      userIdRef.current = data.user.id;
      setSession(data.session);

      try {
        const result = await syncReminders(data.user.id, {
          rescheduleNotifications: true,
        });
        setLastSyncedAt(result.syncedAt);
      } catch {
        console.warn("Signed in, but initial reminder sync failed.");
      }
    },
    []
  );

  const signUp = useCallback(async (email: string, password: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error(
        "Cloud accounts are not configured yet. Add your Supabase keys to mobile/.env."
      );
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: Linking.createURL("/login"),
      },
    });

    if (error) {
      throw new Error(error.message);
    }

    if (!data.session || !data.user) {
      return { needsEmailConfirmation: true };
    }

    userIdRef.current = data.user.id;
    setSession(data.session);

    try {
      const result = await syncReminders(data.user.id, {
        rescheduleNotifications: true,
      });
      setLastSyncedAt(result.syncedAt);
    } catch {
      console.warn("Account created, but initial reminder sync failed.");
    }

    return { needsEmailConfirmation: false };
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error(
        "Cloud accounts are not configured yet. Add your Supabase keys to mobile/.env."
      );
    }

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      {
        redirectTo: Linking.createURL("/login"),
      }
    );

    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    await clearLocalDataForSignOut();

    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.warn("Remote sign out returned an error.");
      }
    }

    userIdRef.current = null;
    setSession(null);
    setLastSyncedAt(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error("Cloud accounts are not configured yet.");
    }

    const { error } = await supabase.rpc("delete_own_account");
    if (error) {
      throw new Error(error.message);
    }

    await clearLocalDataForSignOut();
    await supabase.auth.signOut().catch(() => undefined);

    userIdRef.current = null;
    setSession(null);
    setLastSyncedAt(null);
  }, []);

  const hasPendingLocalChanges = useCallback(
    () => hasUnsyncedLocalChanges().catch(() => false),
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      syncing,
      lastSyncedAt,
      syncNow,
      signIn,
      signUp,
      resetPassword,
      signOut,
      deleteAccount,
      hasPendingLocalChanges,
    }),
    [
      loading,
      session,
      syncing,
      lastSyncedAt,
      syncNow,
      signIn,
      signUp,
      resetPassword,
      signOut,
      deleteAccount,
      hasPendingLocalChanges,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider.");
  }
  return context;
}
