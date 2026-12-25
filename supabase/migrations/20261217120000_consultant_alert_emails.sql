begin;
create table public.consultant_alert_emails (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event in ('account','pending','accepted','declined','cancelled','order')),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  state text not null default 'queued' check (state in ('queued','sending','sent','failed')),
  attempts integer not null default 0,
  next_at timestamptz default now(),
  sent_at timestamptz
);
alter table public.consultant_alert_emails enable row level security;
revoke all on public.consultant_alert_emails from public, anon, authenticated;
grant select, update on public.consultant_alert_emails to service_role;
create index consultant_alert_due on public.consultant_alert_emails(next_at) where state in ('queued','sending');

create function private.queue_consultant_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'consultant_stock_requests' then
    if tg_op = 'UPDATE' and old.status = new.status then return new; end if;
    insert into public.consultant_alert_emails(event,recipient_id)
      values (new.status, case when new.status in ('accepted','declined') then new.requester_id else new.owner_id end);
  elsif tg_table_name = 'lead_team_memberships' then
    if tg_op = 'UPDATE' and old.status = 'pending' and old.deletion_requested_at is null
      then return new; end if;
    insert into public.consultant_alert_emails(event,recipient_id)
      select 'account', id from public.profiles where is_admin;
  end if;
  return new;
end;
$$;
revoke all on function private.queue_consultant_alert() from public, anon, authenticated;
create trigger stock_alert after insert or update of status on public.consultant_stock_requests
  for each row execute function private.queue_consultant_alert();
create trigger account_alert after insert or update on public.lead_team_memberships
  for each row when (new.status = 'pending' and new.deletion_requested_at is null)
  execute function private.queue_consultant_alert();

-- Catalogue orders already have a separate delivery queue.
create function private.queue_other_client_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.consultant_alert_emails(event,recipient_id) values ('order', new.owner_id);
  return new;
end;
$$;
revoke all on function private.queue_other_client_order() from public, anon, authenticated;
create trigger other_client_order_alert after insert on public.crm_orders
  for each row when (new.source = 'client' and new.catalogue_request_id is null and new.status <> 'cancelled')
  execute function private.queue_other_client_order();

create function public.claim_consultant_alert_emails()
returns table (id uuid, event text, recipient text, attempts integer)
language sql security definer set search_path = '' as $$
  update public.consultant_alert_emails q
  set state = 'sending', attempts = q.attempts + 1, next_at = now() + interval '5 minutes'
  from (
    select job.id, case when u.email_confirmed_at is not null and
      (p.is_admin or (job.event <> 'account' and p.account_status is distinct from 'suspended' and m.status = 'verified'))
      then nullif(btrim(u.email), '') end as recipient
    from public.consultant_alert_emails job
    join auth.users u on u.id = job.recipient_id
    left join public.profiles p on p.id = u.id
    left join public.lead_team_memberships m on m.user_id = u.id
    where job.state in ('queued','sending') and job.next_at <= now() and job.attempts < 3
    order by job.next_at, job.id limit 10 for update of job skip locked
  ) due
  where q.id = due.id
  returning q.id, q.event, due.recipient, q.attempts;
$$;
revoke all on function public.claim_consultant_alert_emails() from public, anon, authenticated;
grant execute on function public.claim_consultant_alert_emails() to service_role;
commit;
