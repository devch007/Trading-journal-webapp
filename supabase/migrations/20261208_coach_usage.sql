-- Migration: 20261208_coach_usage.sql
-- Counts each trader's coach messages per day, so one account cannot run up the AI bill.
-- The server calls bump_coach_usage() with the trader's own sign-in; it adds one and returns the day's count.
-- Until this is run the coach keeps working, without a daily limit. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.coach_usage (
  "userId" uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "day"    date NOT NULL,
  "count"  integer NOT NULL DEFAULT 0,
  PRIMARY KEY ("userId", "day")
);

ALTER TABLE public.coach_usage ENABLE ROW LEVEL SECURITY;

-- Traders can read their own count. Nobody writes to the table directly; only the function below does.
DROP POLICY IF EXISTS "coach_usage_select_own" ON public.coach_usage;
CREATE POLICY "coach_usage_select_own" ON public.coach_usage FOR SELECT USING (auth.uid() = "userId");

CREATE OR REPLACE FUNCTION public.bump_coach_usage()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  n integer;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  INSERT INTO public.coach_usage ("userId", "day", "count")
  VALUES (uid, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT ("userId", "day") DO UPDATE SET "count" = public.coach_usage."count" + 1
  RETURNING "count" INTO n;
  RETURN n;
END;
$$;

REVOKE ALL ON FUNCTION public.bump_coach_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bump_coach_usage() TO authenticated;
