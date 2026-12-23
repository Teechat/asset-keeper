-- =====================================================
-- 003 — Sign-in links + database lockdown
-- Run once in Supabase → SQL Editor. Safe to run again.
-- =====================================================

-- One-time sign-in links sent by the LINE bot.
-- Only a SHA-256 hash of each token is stored, never the token itself.
CREATE TABLE IF NOT EXISTS public.login_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_login_tokens_expires_at ON public.login_tokens(expires_at);

-- Purchase price for the Value tab (no-op if it already exists)
ALTER TABLE public.assets ADD COLUMN IF NOT EXISTS purchase_price NUMERIC;

-- Row-level security on, with no policies: the public (anon) key can read
-- or change nothing. The app only uses the service role key, server-side.
ALTER TABLE public.users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_tokens ENABLE ROW LEVEL SECURITY;

-- Belt and braces: remove table access from the public roles entirely,
-- so a future policy mistake can't open the data either.
REVOKE ALL ON TABLE public.users, public.assets, public.reminders, public.login_tokens
  FROM anon, authenticated;

-- Clears Supabase's "Function Search Path Mutable" warning
ALTER FUNCTION public.update_updated_at() SET search_path = public;
