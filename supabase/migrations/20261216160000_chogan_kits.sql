begin;
create table public.chogan_kits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  contact_email text not null check (char_length(contact_email) between 3 and 254),
  title text not null check (char_length(btrim(title)) between 1 and 90),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  price_cents integer not null check (price_cents between 1 and 9999999),
  photo bytea not null check (octet_length(photo) between 4 and 500000),
  created_at timestamptz not null default now()
);
create index chogan_kits_recent on public.chogan_kits(created_at desc, id);
create index chogan_kits_owner on public.chogan_kits(owner_id, created_at desc);
alter table public.chogan_kits enable row level security;
revoke all on public.chogan_kits from public, anon, authenticated;
grant select, insert, delete on public.chogan_kits to service_role;
commit;
