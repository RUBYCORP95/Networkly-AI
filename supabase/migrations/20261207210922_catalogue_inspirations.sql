begin;

create table public.catalogue_inspiration_access (
  catalogue_id uuid primary key references public.public_catalogues(id) on delete cascade,
  password_hash text not null,
  attempt_window timestamptz not null default now(),
  attempts integer not null default 0
);
alter table public.catalogue_inspiration_access enable row level security;
revoke all on public.catalogue_inspiration_access from public, anon, authenticated;
grant select, insert, update on public.catalogue_inspiration_access to service_role;

create function public.consume_catalogue_inspiration_attempt(target_catalogue uuid)
returns boolean language sql set search_path = '' as $$
  with counted as (
    update public.catalogue_inspiration_access
    set attempts = case when attempt_window <= now() - interval '5 minutes' then 1 else attempts + 1 end,
        attempt_window = case when attempt_window <= now() - interval '5 minutes' then now() else attempt_window end
    where catalogue_id = target_catalogue and (attempts < 24 or attempt_window <= now() - interval '5 minutes')
    returning 1
  )
  select exists (select 1 from counted);
$$;
revoke all on function public.consume_catalogue_inspiration_attempt(uuid) from public, anon, authenticated;
grant execute on function public.consume_catalogue_inspiration_attempt(uuid) to service_role;

insert into storage.buckets (id, name, public)
values ('catalogue-inspirations', 'catalogue-inspirations', false);

commit;
