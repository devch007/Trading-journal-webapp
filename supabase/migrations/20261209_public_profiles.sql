-- Migration: 20261209_public_profiles.sql
-- A public page for each trader who wants one, at /u/<handle>.
-- Only a ready-made summary is stored here (the numbers and charts the trader chose to show).
-- Trades themselves stay private in their own tables. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.public_profiles (
  "userId"    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  "handle"    text NOT NULL UNIQUE CHECK ("handle" ~ '^[a-z0-9_]{3,24}$'),
  "published" boolean NOT NULL DEFAULT false,
  "settings"  jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size("settings") < 16384),
  "snapshot"  jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size("snapshot") < 262144),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;

-- Anyone, signed in or not, can read a published page. The owner can always read their own.
DROP POLICY IF EXISTS "public_profiles_read" ON public.public_profiles;
CREATE POLICY "public_profiles_read" ON public.public_profiles FOR SELECT USING ("published" = true OR auth.uid() = "userId");
DROP POLICY IF EXISTS "public_profiles_insert_own" ON public.public_profiles;
CREATE POLICY "public_profiles_insert_own" ON public.public_profiles FOR INSERT WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "public_profiles_update_own" ON public.public_profiles;
CREATE POLICY "public_profiles_update_own" ON public.public_profiles FOR UPDATE USING (auth.uid() = "userId") WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "public_profiles_delete_own" ON public.public_profiles;
CREATE POLICY "public_profiles_delete_own" ON public.public_profiles FOR DELETE USING (auth.uid() = "userId");

GRANT SELECT ON public.public_profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.public_profiles TO authenticated;
