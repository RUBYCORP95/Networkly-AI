begin;

create table public.crm_catalogue_consultant_emails (
  order_id uuid primary key references public.crm_orders(id) on delete cascade,
  state text not null default 'queued' check (state in ('queued', 'sending', 'sent', 'failed')),
  attempts integer not null default 0,
  next_at timestamptz default now(),
  sent_at timestamptz
);

create index crm_catalogue_consultant_emails_due on public.crm_catalogue_consultant_emails(next_at)
  where state in ('queued', 'sending');

alter table public.crm_catalogue_consultant_emails enable row level security;
revoke all on public.crm_catalogue_consultant_emails from public, anon, authenticated;
grant select, update on public.crm_catalogue_consultant_emails to service_role;

create function private.queue_catalogue_consultant_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.crm_catalogue_consultant_emails(order_id)
    values (new.id) on conflict (order_id) do nothing;
  return new;
end;
$$;
revoke all on function private.queue_catalogue_consultant_email() from public, anon, authenticated;

create trigger queue_catalogue_consultant_email
after insert on public.crm_orders
for each row when (new.catalogue_request_id is not null)
execute function private.queue_catalogue_consultant_email();

create function public.claim_catalogue_consultant_emails()
returns table (order_id uuid, order_number text, recipient text, attempts integer)
language sql security definer set search_path = '' as $$
  update public.crm_catalogue_consultant_emails q
  set state = 'sending', attempts = q.attempts + 1, next_at = now() + interval '5 minutes'
  from (
    select job.order_id, o.order_number, case
      when p.account_status = 'active' and u.email_confirmed_at is not null
        then nullif(btrim(u.email), '') end as recipient
    from public.crm_catalogue_consultant_emails job
    join public.crm_orders o on o.id = job.order_id
    join public.profiles p on p.id = o.owner_id
    join auth.users u on u.id = o.owner_id
    where job.state in ('queued', 'sending') and job.next_at <= now() and job.attempts < 3
    order by job.next_at, job.order_id limit 10 for update of job skip locked
  ) due
  where q.order_id = due.order_id
  returning q.order_id, due.order_number, due.recipient, q.attempts;
$$;

revoke all on function public.claim_catalogue_consultant_emails() from public, anon, authenticated;
grant execute on function public.claim_catalogue_consultant_emails() to service_role;

commit;
