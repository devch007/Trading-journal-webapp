-- Futures accounts (prop / personal) with dollar-based daily loss and drawdown rules.
-- futures_trades."accountId" points at these rows.

CREATE TABLE IF NOT EXISTS public.futures_accounts (
  "id"             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "name"           text NOT NULL,
  "firm"           text,
  "kind"           text NOT NULL DEFAULT 'prop' CHECK ("kind" IN ('prop','personal')),
  "size"           numeric(14,2) NOT NULL DEFAULT 0,
  "dailyLossLimit" numeric(14,2),
  "maxDrawdown"    numeric(14,2),
  "drawdownMode"   text NOT NULL DEFAULT 'trailing' CHECK ("drawdownMode" IN ('trailing','static')),
  "createdAt"      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS futures_accounts_user_idx ON public.futures_accounts ("userId");
CREATE INDEX IF NOT EXISTS futures_trades_account_idx ON public.futures_trades ("accountId");

ALTER TABLE public.futures_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "futures_accounts_select_own" ON public.futures_accounts;
CREATE POLICY "futures_accounts_select_own" ON public.futures_accounts FOR SELECT USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_accounts_insert_own" ON public.futures_accounts;
CREATE POLICY "futures_accounts_insert_own" ON public.futures_accounts FOR INSERT WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_accounts_update_own" ON public.futures_accounts;
CREATE POLICY "futures_accounts_update_own" ON public.futures_accounts FOR UPDATE USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_accounts_delete_own" ON public.futures_accounts;
CREATE POLICY "futures_accounts_delete_own" ON public.futures_accounts FOR DELETE USING (auth.uid() = "userId");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.futures_accounts;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
