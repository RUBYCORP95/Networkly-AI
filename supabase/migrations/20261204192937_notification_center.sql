begin;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  consultant_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('catalogue','qr','host','case','birthday','followup','payment','announcement')),
  title text not null,
  message text not null,
  order_id uuid references public.crm_orders(id) on delete set null,
  action_url text,
  metadata jsonb not null default '{}',
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deduplication_key text not null,
  unique (consultant_id,deduplication_key)
);
create index notifications_history on public.notifications(consultant_id,created_at desc,id) where deleted_at is null;
create index notifications_unread on public.notifications(consultant_id) where deleted_at is null and not is_read;
alter table public.notifications enable row level security;
revoke all on public.notifications from public,anon,authenticated;
grant select on public.notifications to authenticated,service_role;
grant update(is_read,read_at,deleted_at) on public.notifications to authenticated;
create policy notification_owner on public.notifications to authenticated
  using (consultant_id = (select auth.uid())) with check (consultant_id = (select auth.uid()));
alter publication supabase_realtime add table public.notifications;

create table public.notification_email_preferences (
  consultant_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('birthday','followup','announcement')),
  enabled boolean not null,
  primary key (consultant_id,type)
);
alter table public.notification_email_preferences enable row level security;
revoke all on public.notification_email_preferences from public,anon,authenticated;
grant select,insert,update on public.notification_email_preferences to authenticated;
create policy preference_owner on public.notification_email_preferences to authenticated
  using (consultant_id = (select auth.uid())) with check (consultant_id = (select auth.uid()));

create table public.notification_emails (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  audience text not null check (audience in ('consultant','customer')),
  state text not null default 'queued' check (state in ('queued','sending','sent','failed')),
  attempts integer not null default 0,
  total_attempts integer not null default 0,
  next_at timestamptz default now(),
  attempted_at timestamptz,
  sent_at timestamptz,
  last_error text,
  provider_id text,
  unique(notification_id,audience)
);
create index notification_emails_due on public.notification_emails(next_at,id) where state in ('queued','sending');
alter table public.notification_emails enable row level security;
revoke all on public.notification_emails from public,anon,authenticated;
grant select,update on public.notification_emails to service_role;

create function private.add_notification(
  owner uuid, kind text, heading text, body text, related_order uuid, path text, extra jsonb,
  event_key text, send_consultant boolean, send_customer boolean, occurred_at timestamptz default now()
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare notification uuid;
begin
  insert into public.notifications(consultant_id,type,title,message,order_id,action_url,metadata,deduplication_key,created_at)
  values(owner,kind,heading,body,related_order,path,extra,event_key,occurred_at)
  on conflict (consultant_id,deduplication_key) do nothing returning id into notification;
  if notification is not null then
    insert into public.notification_emails(notification_id,audience)
    select notification,audience from (values ('consultant',send_consultant),('customer',send_customer)) as recipients(audience,enabled)
    where enabled;
  end if;
  return notification;
end;
$$;
revoke all on function private.add_notification(uuid,text,text,text,uuid,text,jsonb,text,boolean,boolean,timestamptz) from public,anon,authenticated;

create function private.record_order_notification(order_row public.crm_orders, payment boolean, send_email boolean)
returns uuid language plpgsql set search_path = '' as $$
declare category text;
declare heading text;
declare customer text := coalesce(nullif(order_row.buyer->>'name',''),'Un client');
begin
  if payment then
    category := 'payment';
    heading := 'Paiement confirmé';
  else
    select case h.kind when 'meeting' then 'host' when 'case' then 'case' end into category
      from public.crm_host_sessions h where h.id = order_row.host_session_id and h.owner_id = order_row.owner_id;
    category := coalesce(category, case when order_row.catalogue_request_id is not null then
      case when current_setting('tesami.order_channel',true) = 'qr' then 'qr' else 'catalogue' end end);
    if category is null then return null; end if;
    heading := case category when 'host' then 'Nouvelle commande hôte / hôtesse'
      when 'case' then 'Nouvelle commande mallette voyageuse'
      when 'qr' then 'Nouvelle commande via QR code' else 'Nouvelle commande catalogue' end;
  end if;
  return private.add_notification(order_row.owner_id,category,heading,
    case when payment then 'Le paiement de la commande de ' || customer || ' a été confirmé.'
      else customer || ' vient de passer une commande.' end,
    order_row.id,'/consultant/clients?view=orders&order=' || order_row.id || '#' || order_row.id,
    jsonb_build_object('reference',coalesce(order_row.order_number,'BC-' || upper(left(replace(order_row.id::text,'-',''),12))),'total_cents',coalesce(order_row.total_cents,0)+order_row.shipping_cents),
    (case when payment then 'payment:' else 'order:' end) || order_row.id,
    send_email, send_email and not payment and order_row.catalogue_request_id is not null,
    case when payment then now() else order_row.created_at end);
end;
$$;
revoke all on function private.record_order_notification(public.crm_orders,boolean,boolean) from public,anon,authenticated;

create function private.notify_crm_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.source = 'client' then perform private.record_order_notification(new,false,true); end if;
  elsif new.payment_status = 'paid' and old.payment_status <> 'paid' and (select auth.role()) = 'service_role' then
    perform private.record_order_notification(new,true,true);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_crm_order() from public,anon,authenticated;
create trigger notify_crm_order after insert or update of payment_status on public.crm_orders
  for each row execute function private.notify_crm_order();

-- Preserve the history and its recorded delivery outcome without emailing past customers again.
select private.record_order_notification(o,false,false)
  from public.crm_orders o where o.catalogue_request_id is not null;
insert into public.notification_emails(notification_id,audience,state,attempts,total_attempts,next_at,sent_at,last_error)
  select n.id,'consultant',case when q.state = 'sending' then 'failed' else q.state end,
    q.attempts,q.attempts,case when q.state = 'queued' then q.next_at end,q.sent_at,
    case when q.state in ('failed','sending') then 'Ancien envoi sans motif enregistré' end
  from public.crm_catalogue_consultant_emails q join public.notifications n
    on n.order_id=q.order_id and n.deduplication_key='order:' || q.order_id;

insert into public.notification_emails(notification_id,audience,state,next_at,last_error)
  select n.id,'consultant','failed',null,'Commande antérieure à la mise en service des alertes e-mail'
  from public.notifications n where n.order_id is not null and n.deduplication_key='order:' || n.order_id
  on conflict (notification_id,audience) do nothing;
drop trigger queue_catalogue_consultant_email on public.crm_orders;

create function public.checkout_public_catalogue_qr(
  catalogue uuid,context_token uuid,cart jsonb,code_input text,mode_input text,submission uuid,
  expected_total integer,customer_data jsonb,destination text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform set_config('tesami.order_channel','qr',true);
  return public.checkout_public_catalogue(catalogue,context_token,cart,code_input,mode_input,
    submission,expected_total,customer_data,destination);
end;
$$;
revoke all on function public.checkout_public_catalogue_qr(uuid,uuid,jsonb,text,text,uuid,integer,jsonb,text)
  from public,anon,authenticated;
grant execute on function public.checkout_public_catalogue_qr(uuid,uuid,jsonb,text,text,uuid,integer,jsonb,text)
  to service_role;

create function public.claim_notification_emails()
returns table(id uuid, notification_id uuid, audience text, attempts integer, consultant_id uuid,
  order_id uuid, type text, title text, message text, action_url text, email text, full_name text)
language sql security definer set search_path = '' as $$
  with due as (
    select e.id from public.notification_emails e
    where e.state in ('queued','sending') and e.next_at <= now() and e.attempts < 5
    order by e.next_at,e.id limit 10 for update skip locked
  ), claimed as (
    update public.notification_emails e set state='sending',attempts=e.attempts+1,total_attempts=e.total_attempts+1,
      attempted_at=now(),next_at=now()+interval '3 minutes'
    from due where e.id=due.id returning e.*
  )
  select e.id,e.notification_id,e.audience,e.attempts,n.consultant_id,n.order_id,n.type,n.title,
    n.message,n.action_url,case when u.email_confirmed_at is not null then u.email end,p.full_name
  from claimed e join public.notifications n on n.id=e.notification_id
    join auth.users u on u.id=n.consultant_id left join public.profiles p on p.id=n.consultant_id;
$$;

create function public.generate_consultant_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Europe/Paris')::date;
begin
  perform private.add_notification(c.owner_id,'birthday','Anniversaire client','C’est l’anniversaire de ' || c.name || '.',
    null,'/consultant/clients?client=' || c.id,'{}','birthday:' || c.id || ':' || extract(year from today),
    coalesce(p.enabled,false),false)
  from public.crm_clients c left join public.notification_email_preferences p
    on p.consultant_id=c.owner_id and p.type='birthday'
  where c.archived_at is null and c.birthday_notification
    and (to_char(c.birth_date,'MM-DD')=to_char(today,'MM-DD') or
      (to_char(c.birth_date,'MM-DD')='02-29' and to_char(today,'MM-DD')='02-28'
        and extract(day from today+1)=1));

  perform private.add_notification(f.owner_id,'followup','Prospect à recontacter','Relance prévue pour ' || c.name || '.',
    null,'/consultant/clients?client=' || c.id,'{}','followup:' || f.id,
    coalesce(p.enabled,false),false)
  from public.crm_followups f join public.crm_clients c on c.id=f.client_id and c.owner_id=f.owner_id
  left join public.notification_email_preferences p on p.consultant_id=f.owner_id and p.type='followup'
  where f.notification and f.completed_at is null and f.due_date <= today and c.archived_at is null;
end;
$$;

create function public.publish_consultant_announcement(
  target uuid, heading text, body text, send_email boolean, event_id uuid
) returns integer language plpgsql security definer set search_path = '' as $$
declare created integer;
begin
  if heading is null or char_length(btrim(heading)) not between 1 and 120 or body is null
    or char_length(btrim(body)) not between 1 and 2000 or event_id is null then
    raise exception 'Annonce invalide';
  end if;
  select count(result.id) into created
  from public.lead_team_memberships m join public.profiles p on p.id=m.user_id
  left join public.notification_email_preferences pref on pref.consultant_id=m.user_id and pref.type='announcement'
  cross join lateral (select private.add_notification(m.user_id,'announcement',btrim(heading),btrim(body),
    null,null,'{}','announcement:' || event_id,send_email and coalesce(pref.enabled,true),false) as id) result
  where m.status='verified' and p.account_status <> 'suspended' and (target is null or target=m.user_id);
  return created;
end;
$$;
revoke all on function public.claim_notification_emails(),public.generate_consultant_reminders(),
  public.publish_consultant_announcement(uuid,text,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.claim_notification_emails(),public.generate_consultant_reminders(),
  public.publish_consultant_announcement(uuid,text,text,boolean,uuid) to service_role;

commit;
