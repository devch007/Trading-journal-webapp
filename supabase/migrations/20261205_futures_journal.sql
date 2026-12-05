-- ─────────────────────────────────────────────────────────────────────────────
-- Futures Journal: trades + daily journal
-- Column names are camelCase (quoted) to match the existing `trades` / `accounts`
-- tables and the Supabase JS client usage in the app.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.futures_trades (
  "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "accountId"       uuid,
  "date"            timestamptz NOT NULL DEFAULT now(),
  "exitDate"        timestamptz,
  "symbol"          text NOT NULL,
  "contractMonth"   text,
  "direction"       text NOT NULL CHECK ("direction" IN ('LONG','SHORT')),
  "contracts"       integer NOT NULL DEFAULT 1 CHECK ("contracts" > 0),
  "entry"           numeric(18,6) NOT NULL,
  "exit"            numeric(18,6) NOT NULL,
  "stopLoss"        numeric(18,6),
  "takeProfit"      numeric(18,6),
  "tickSize"        numeric(18,8) NOT NULL,
  "tickValue"       numeric(18,6) NOT NULL,
  "ticks"           numeric(18,4) NOT NULL DEFAULT 0,
  "points"          numeric(18,6) NOT NULL DEFAULT 0,
  "grossPnl"        numeric(14,2) NOT NULL DEFAULT 0,
  "fees"            numeric(14,2) NOT NULL DEFAULT 0,
  "pnl"             numeric(14,2) NOT NULL DEFAULT 0,
  "isPositive"      boolean NOT NULL DEFAULT false,
  "riskDollars"     numeric(14,2),
  "rMultiple"       numeric(10,2),
  "mae"             numeric(14,2),
  "mfe"             numeric(14,2),
  "durationMinutes" integer,
  "session"         text,
  "timeframe"       text,
  "setup"           text,
  "strategy"        text,
  "marketCondition" text,
  "bias"            text,
  "confidence"      text,
  "tags"            jsonb DEFAULT '[]'::jsonb,
  "mistakes"        jsonb DEFAULT '[]'::jsonb,
  "emotions"        jsonb DEFAULT '[]'::jsonb,
  "rating"          integer CHECK ("rating" BETWEEN 1 AND 10),
  "notes"           text,
  "lessons"         text,
  "proof"           text,
  "createdAt"       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS futures_trades_user_date_idx ON public.futures_trades ("userId", "date" DESC);
CREATE INDEX IF NOT EXISTS futures_trades_user_symbol_idx ON public.futures_trades ("userId", "symbol");

ALTER TABLE public.futures_trades ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "futures_trades_select_own" ON public.futures_trades;
CREATE POLICY "futures_trades_select_own" ON public.futures_trades FOR SELECT USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_trades_insert_own" ON public.futures_trades;
CREATE POLICY "futures_trades_insert_own" ON public.futures_trades FOR INSERT WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_trades_update_own" ON public.futures_trades;
CREATE POLICY "futures_trades_update_own" ON public.futures_trades FOR UPDATE USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_trades_delete_own" ON public.futures_trades;
CREATE POLICY "futures_trades_delete_own" ON public.futures_trades FOR DELETE USING (auth.uid() = "userId");

-- ── Daily journal (one row per user per trading day) ──
CREATE TABLE IF NOT EXISTS public.futures_daily_journal (
  "id"             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId"         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "date"           date NOT NULL,
  "premarketBias"  text,
  "keyLevels"      text,
  "plan"           text,
  "newsEvents"     text,
  "review"         text,
  "lessons"        text,
  "mood"           text,
  "energy"         integer CHECK ("energy" BETWEEN 1 AND 5),
  "focus"          integer CHECK ("focus" BETWEEN 1 AND 5),
  "planFollowed"   boolean,
  "grade"          text,
  "createdAt"      timestamptz NOT NULL DEFAULT now(),
  "updatedAt"      timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("userId", "date")
);

ALTER TABLE public.futures_daily_journal ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "futures_daily_select_own" ON public.futures_daily_journal;
CREATE POLICY "futures_daily_select_own" ON public.futures_daily_journal FOR SELECT USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_daily_insert_own" ON public.futures_daily_journal;
CREATE POLICY "futures_daily_insert_own" ON public.futures_daily_journal FOR INSERT WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_daily_update_own" ON public.futures_daily_journal;
CREATE POLICY "futures_daily_update_own" ON public.futures_daily_journal FOR UPDATE USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "futures_daily_delete_own" ON public.futures_daily_journal;
CREATE POLICY "futures_daily_delete_own" ON public.futures_daily_journal FOR DELETE USING (auth.uid() = "userId");

-- Realtime
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.futures_trades;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.futures_daily_journal;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
