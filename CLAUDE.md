# Project notes for Claude

- Always commit and push directly to `main`. The site deploys from `main` (Vercel), so work on other branches is not visible to the user.
- New Supabase tables need a migration file under `supabase/migrations/`; the user runs it manually in the Supabase SQL editor.
