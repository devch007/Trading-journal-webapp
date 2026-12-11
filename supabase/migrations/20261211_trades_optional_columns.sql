-- Adds the newer trade fields to an older "trades" table. Safe to run more than once.
alter table public.trades add column if not exists "commission" numeric;
alter table public.trades add column if not exists "strategy" text;
alter table public.trades add column if not exists "notes" text;
alter table public.trades add column if not exists "emotions" jsonb;
alter table public.trades add column if not exists "tags" jsonb;
alter table public.trades add column if not exists "rating" numeric;
alter table public.trades add column if not exists "checklist" jsonb;
alter table public.trades add column if not exists "tradeType" text;
alter table public.trades add column if not exists "sentiment" text;
notify pgrst, 'reload schema';
