-- Chart screenshot kept with a CFD trade. Safe to run more than once.
alter table public.trades add column if not exists "proof" text;
notify pgrst, 'reload schema';
