-- ExpiryBox: Authentication & Cloud Sync Schema (Supabase / PostgreSQL)
-- Run this migration in your Supabase SQL Editor (Dashboard -> SQL Editor).

CREATE TABLE IF NOT EXISTS public.reminders (
  id              UUID PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  category        TEXT NOT NULL,
  expiry_date     TEXT NOT NULL,
  reminder_date   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.reminder_alerts (
  id              TEXT PRIMARY KEY,
  reminder_id     UUID NOT NULL REFERENCES public.reminders(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type            TEXT NOT NULL CHECK (type IN ('preset', 'custom')),
  offset_days     INTEGER,
  scheduled_date  TIMESTAMPTZ NOT NULL,
  enabled         BOOLEAN NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);

-- Indexes for fast delta sync per user
CREATE INDEX IF NOT EXISTS idx_reminders_user_updated
  ON public.reminders (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_alerts_reminder
  ON public.reminder_alerts (reminder_id);
CREATE INDEX IF NOT EXISTS idx_alerts_user_updated
  ON public.reminder_alerts (user_id, updated_at);

-- Automatically maintain updated_at on server writes
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reminders_updated_at ON public.reminders;
CREATE TRIGGER trg_reminders_updated_at
  BEFORE UPDATE ON public.reminders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_reminder_alerts_updated_at ON public.reminder_alerts;
CREATE TRIGGER trg_reminder_alerts_updated_at
  BEFORE UPDATE ON public.reminder_alerts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Row Level Security (strict per-user isolation)
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own reminders" ON public.reminders;
CREATE POLICY "Users manage own reminders"
  ON public.reminders FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own alerts" ON public.reminder_alerts;
CREATE POLICY "Users manage own alerts"
  ON public.reminder_alerts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- In-app account deletion RPC (required by Google Play & Apple App Store).
-- Deletes the authenticated user's auth record; ON DELETE CASCADE removes
-- all rows in public.reminders and public.reminder_alerts automatically.
CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id UUID := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM auth.users WHERE id = current_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
