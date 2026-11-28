-- Run once in Supabase SQL editor
alter table public.profiles
  add column if not exists onchain_snapshot jsonb,
  add column if not exists onchain_snapshot_at timestamptz;

comment on column public.profiles.onchain_snapshot is 'Cached onchain footprint for public profile rendering';
comment on column public.profiles.onchain_snapshot_at is 'When onchain_snapshot was last refreshed';
