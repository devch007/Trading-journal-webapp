-- Migration: 20261207_user_documents.sql
-- Saves the trader's own writing to their account instead of one browser:
-- trading rules and checklist ("rules"), profile details ("profile"), weekly report notes ("report_note:<week>").
-- One row per user and key. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.user_documents (
  "userId"    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  "key"       text NOT NULL CHECK (char_length("key") BETWEEN 1 AND 120),
  "data"      jsonb NOT NULL,
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("userId", "key")
);

ALTER TABLE public.user_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_documents_select_own" ON public.user_documents;
CREATE POLICY "user_documents_select_own" ON public.user_documents FOR SELECT USING (auth.uid() = "userId");
DROP POLICY IF EXISTS "user_documents_insert_own" ON public.user_documents;
CREATE POLICY "user_documents_insert_own" ON public.user_documents FOR INSERT WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "user_documents_update_own" ON public.user_documents;
CREATE POLICY "user_documents_update_own" ON public.user_documents FOR UPDATE USING (auth.uid() = "userId") WITH CHECK (auth.uid() = "userId");
DROP POLICY IF EXISTS "user_documents_delete_own" ON public.user_documents;
CREATE POLICY "user_documents_delete_own" ON public.user_documents FOR DELETE USING (auth.uid() = "userId");
