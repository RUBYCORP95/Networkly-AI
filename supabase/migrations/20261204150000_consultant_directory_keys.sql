begin;
set local lock_timeout = '2s';

-- The shared directory receives a random reference, never an Auth account ID.
alter table public.profiles
  add column directory_reference uuid not null default gen_random_uuid() unique;

commit;
