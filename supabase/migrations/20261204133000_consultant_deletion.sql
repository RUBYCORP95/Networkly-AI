begin;
set local lock_timeout = '2s';

create table public.consultant_deletions (
  account_id uuid primary key,
  administrator uuid not null,
  requested_at timestamptz not null default now(),
  deleted_at timestamptz,
  reason text check (char_length(reason) <= 500),
  result text not null default 'running' check (result in ('running','failed','deleted')),
  subscription_status text not null default 'pending' check (subscription_status in ('pending','none','cancelled','failed')),
  failed_step text,
  sheet_reviewed_by uuid,
  sheet_reviewed_at timestamptz,
  attempt uuid,
  lease_until timestamptz
);

alter table public.profiles add column deletion_requested_at timestamptz;
alter table public.lead_team_memberships add column deletion_requested_at timestamptz;

create table public.consultant_document_archive (
  account_id uuid not null,
  document_type text not null,
  document_id uuid not null,
  document jsonb not null,
  retain_until date not null,
  primary key (account_id, document_type, document_id)
);

alter table public.consultant_deletions enable row level security;
alter table public.consultant_document_archive enable row level security;
revoke all on public.consultant_deletions, public.consultant_document_archive from public, anon, authenticated;
grant select, update on public.consultant_deletions to service_role;

create function public.consultant_token_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is null or (
    exists (select 1 from auth.users where id = auth.uid())
    and not exists (select 1 from public.consultant_deletions where account_id = auth.uid())
  );
$$;

revoke all on function public.consultant_token_allowed() from public;
grant execute on function public.consultant_token_allowed() to authenticated, anon, service_role;

do $$
declare relation record;
begin
  for relation in
    select schemaname, tablename from pg_catalog.pg_tables
    where rowsecurity and (schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects'))
  loop
    execute format('create policy consultant_token_allowed on %I.%I as restrictive for all to authenticated, anon using ((select public.consultant_token_allowed())) with check ((select public.consultant_token_allowed()))', relation.schemaname, relation.tablename);
  end loop;
end
$$;

create function public.assert_consultant_delete_dependencies() returns void
language plpgsql set search_path = public, pg_catalog as $$
begin
  if exists (
    with recursive affected(relation) as (
      select 'auth.users'::regclass::oid
      union
      select c.conrelid from pg_constraint c join affected a on a.relation = c.confrelid
      where c.contype = 'f' and c.confdeltype = 'c'
    )
    select 1 from pg_constraint c join affected a on a.relation = c.confrelid
    join pg_class child on child.oid = c.conrelid
    where c.contype = 'f'
      and child.relnamespace <> 'auth'::regnamespace
      and concat(c.conrelid::regclass, '|', c.confrelid::regclass, '|', pg_get_constraintdef(c.oid))
        not in (
      'admin_audit_log|auth.users|FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'admin_audit_log|auth.users|FOREIGN KEY (customer_id) REFERENCES auth.users(id) ON DELETE SET NULL',
      'admin_customer_notes|auth.users|FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'admin_customer_notes|auth.users|FOREIGN KEY (customer_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'ai_media_jobs|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'billing_events|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'consultant_appointments|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'content_items|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_client_invoices|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_client_invoices|crm_clients|FOREIGN KEY (owner_id, client_id) REFERENCES crm_clients(owner_id, id) ON DELETE CASCADE',
      'crm_client_invoices|crm_orders|FOREIGN KEY (owner_id, client_id, order_id) REFERENCES crm_orders(owner_id, client_id, id) ON DELETE CASCADE',
      'crm_clients|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_customer_invites|crm_seller_profiles|FOREIGN KEY (owner_id) REFERENCES crm_seller_profiles(owner_id) ON DELETE CASCADE',
      'crm_finance_entries|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_followups|crm_clients|FOREIGN KEY (owner_id, client_id) REFERENCES crm_clients(owner_id, id) ON DELETE CASCADE',
      'crm_host_clients|crm_clients|FOREIGN KEY (owner_id, client_id) REFERENCES crm_clients(owner_id, id) ON DELETE CASCADE',
      'crm_host_clients|crm_host_sessions|FOREIGN KEY (owner_id, session_id) REFERENCES crm_host_sessions(owner_id, id) ON DELETE CASCADE',
      'crm_host_gifts|crm_host_sessions|FOREIGN KEY (owner_id, session_id) REFERENCES crm_host_sessions(owner_id, id) ON DELETE CASCADE',
      'crm_host_sessions|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_host_sessions|crm_clients|FOREIGN KEY (owner_id, host_client_id) REFERENCES crm_clients(owner_id, id) ON DELETE SET NULL (host_client_id)',
      'crm_invoice_nature_accounts|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_catalogue_consultant_emails|crm_orders|FOREIGN KEY (order_id) REFERENCES crm_orders(id) ON DELETE CASCADE',
      'crm_meeting_order_emails|crm_host_sessions|FOREIGN KEY (owner_id, session_id) REFERENCES crm_host_sessions(owner_id, id)',
      'crm_meeting_order_emails|crm_orders|FOREIGN KEY (order_id) REFERENCES crm_orders(id) ON DELETE CASCADE',
      'crm_meeting_promos|crm_host_sessions|FOREIGN KEY (owner_id, session_id) REFERENCES crm_host_sessions(owner_id, id)',
      'crm_order_links|crm_clients|FOREIGN KEY (owner_id, client_id) REFERENCES crm_clients(owner_id, id) ON DELETE CASCADE',
      'crm_orders|crm_clients|FOREIGN KEY (owner_id, client_id) REFERENCES crm_clients(owner_id, id) ON DELETE CASCADE',
      'crm_orders|crm_host_sessions|FOREIGN KEY (owner_id, host_session_id) REFERENCES crm_host_sessions(owner_id, id) DEFERRABLE INITIALLY DEFERRED',
      'crm_registration_links|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'crm_seller_profiles|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'expert_parfums_historique|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'instagram_discovery_daily_usage|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'integrations|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_assignment_expirations|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_assignments|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_daily_allocations|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_daily_allocations|crm_clients|FOREIGN KEY (user_id, converted_client_id) REFERENCES crm_clients(owner_id, id) ON DELETE SET NULL (converted_client_id)',
      'lead_daily_allocations|lead_daily_generation_requests|FOREIGN KEY (request_id) REFERENCES lead_daily_generation_requests(id) ON DELETE CASCADE',
      'lead_daily_generation_requests|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_preferences|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_private_klaviyo_contacts|auth.users|FOREIGN KEY (manual_review_by) REFERENCES auth.users(id)',
      'lead_team_memberships|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'lead_team_memberships|auth.users|FOREIGN KEY (verified_by) REFERENCES auth.users(id)',
      'media_library|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'profiles|auth.users|FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'public_catalogue_daily|public_catalogues|FOREIGN KEY (owner_id) REFERENCES public_catalogues(owner_id) ON DELETE CASCADE',
      'public_catalogues|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'publish_logs|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'publish_logs|content_items|FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE',
      'publish_targets|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'publish_targets|content_items|FOREIGN KEY (content_id) REFERENCES content_items(id) ON DELETE CASCADE',
      'recruitment_access|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'recruitment_simulations|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'social_connections|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'tesami_billing_operations|auth.users|FOREIGN KEY (account_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'travelling_case_trips|travelling_cases|FOREIGN KEY (owner_id, case_id) REFERENCES travelling_cases(owner_id, id) ON DELETE CASCADE',
      'travelling_cases|auth.users|FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'usage_monthly|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
      'user_publish_settings|auth.users|FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE'
      )
  ) then
    raise exception 'Unreviewed account dependency';
  end if;
end
$$;

create table public.tesami_billing_operations (
  account_id uuid primary key references auth.users(id) on delete cascade,
  operation uuid not null,
  expires_at timestamptz not null
);
alter table public.tesami_billing_operations enable row level security;
revoke all on public.tesami_billing_operations from public, anon, authenticated;

create function public.claim_tesami_billing_operation(p_account uuid, p_operation uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_account::text, 0));
  if not exists (select 1 from public.profiles where id = p_account and deletion_requested_at is null) then
    return 'unavailable';
  end if;
  insert into public.tesami_billing_operations (account_id, operation, expires_at)
    values (p_account, p_operation, now() + interval '2 minutes')
    on conflict (account_id) do update set operation = excluded.operation, expires_at = excluded.expires_at
    where public.tesami_billing_operations.expires_at <= now();
  if found then return 'claimed'; end if;
  return 'busy';
end
$$;

create function public.release_tesami_billing_operation(p_account uuid, p_operation uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.tesami_billing_operations where account_id = p_account and operation = p_operation;
$$;

revoke all on function public.claim_tesami_billing_operation(uuid,uuid),
  public.release_tesami_billing_operation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_tesami_billing_operation(uuid,uuid),
  public.release_tesami_billing_operation(uuid,uuid) to service_role;

create function public.claim_consultant_deletion(
  p_actor uuid, p_target uuid, p_email text, p_reason text, p_attempt uuid, p_sheet_reviewed boolean default false
) returns text language plpgsql security definer set search_path = '' as $$
declare
  job public.consultant_deletions;
  target_email text;
begin
  if p_actor = p_target or not exists (
    select 1 from public.profiles where id = p_actor and is_admin and account_status = 'active'
  ) then return 'forbidden'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_target::text, 0));
  select * into job from public.consultant_deletions where account_id = p_target for update;
  if job.result = 'deleted' then return 'deleted'; end if;
  if job.lease_until > now() or exists (
    select 1 from public.tesami_billing_operations where account_id = p_target and expires_at > now()
  ) then return 'busy'; end if;

  select u.email into target_email from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = p_target and not p.is_admin
    for update of u, p;
  if target_email is null then return 'forbidden'; end if;
  if lower(target_email) is distinct from lower(p_email) then return 'changed'; end if;
  perform public.assert_consultant_delete_dependencies();

  insert into public.consultant_deletions (account_id, administrator, reason, attempt, lease_until)
    values (p_target, p_actor, nullif(p_reason, ''), p_attempt, now() + interval '10 minutes')
    on conflict (account_id) do update set
      attempt = excluded.attempt, lease_until = excluded.lease_until, result = 'running', failed_step = null;

  if p_sheet_reviewed and job.result = 'failed' and job.failed_step = 'sheets' then
    update public.consultant_deletions set sheet_reviewed_by = p_actor, sheet_reviewed_at = now()
      where account_id = p_target;
  end if;

  update auth.users set banned_until = 'infinity' where id = p_target;
  delete from auth.refresh_tokens where user_id = p_target::text;
  delete from auth.sessions where user_id = p_target;
  update public.profiles set account_status = 'suspended', deletion_requested_at = now() where id = p_target;
  update public.lead_team_memberships set deletion_requested_at = now() where user_id = p_target;

  update public.public_catalogues set enabled = false where owner_id = p_target;
  delete from public.recruitment_simulations where owner_id = p_target;
  delete from public.crm_registration_links where owner_id = p_target;
  delete from public.crm_customer_invites where owner_id = p_target;
  delete from public.crm_order_links where owner_id = p_target;
  update public.crm_host_sessions set status = 'cancelled' where owner_id = p_target;
  update public.crm_meeting_promos set active = false where owner_id = p_target;
  update public.consultant_appointments set cancelled = true where owner_id = p_target;
  update public.social_connections set connected = false where user_id = p_target;
  return 'claimed';
end
$$;

-- Anonymized allocations keep previously revealed contacts out of the available stock.
alter table public.lead_daily_allocations alter column user_id drop not null, alter column request_id drop not null;
alter table public.lead_assignments alter column user_id drop not null;

create function public.consultant_deletion_objects(p_target uuid, p_attempt uuid)
returns table(bucket text, path text)
language sql security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
  join public.consultant_deletions d on d.account_id = p_target
  where d.attempt = p_attempt and d.result = 'running'
    and (o.owner_id = p_target::text or
         (o.owner_id is null and split_part(o.name, '/', 1) = p_target::text))
  order by o.bucket_id, o.name limit 100;
$$;

create function public.finish_consultant_deletion(p_target uuid, p_attempt uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job public.consultant_deletions;
  archive_until date := (current_date + interval '10 years')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_target::text, 0));
  select * into job from public.consultant_deletions where account_id = p_target for update;
  if not found or job.result <> 'running' or job.attempt is distinct from p_attempt
    or job.lease_until <= now() or job.subscription_status not in ('none','cancelled') then
    raise exception 'Deletion attempt is no longer valid';
  end if;
  if not exists (select 1 from public.profiles where id = p_target and not is_admin for update) then
    raise exception 'Protected account';
  end if;
  perform public.assert_consultant_delete_dependencies();
  if exists (select 1 from public.consultant_deletion_objects(p_target,p_attempt)) then
    raise exception 'Storage cleanup incomplete';
  end if;

  if exists (
    select 1 from public.crm_meeting_order_emails e join public.crm_orders o on o.id = e.order_id
      where o.owner_id = p_target and e.owner_id <> p_target
    union all
    select 1 from public.publish_logs e join public.content_items c on c.id = e.content_id
      where c.user_id = p_target and e.user_id <> p_target
    union all
    select 1 from public.publish_targets e join public.content_items c on c.id = e.content_id
      where c.user_id = p_target and e.user_id <> p_target
    union all
    select 1 from public.lead_daily_allocations a join public.lead_daily_generation_requests r on r.id = a.request_id
      where r.user_id = p_target and a.user_id is distinct from p_target
    union all
    select 1 from public.admin_customer_notes where admin_id = p_target and customer_id <> p_target
    union all
    select 1 from public.admin_audit_log where admin_id = p_target
    union all
    select 1 from public.lead_team_memberships where verified_by = p_target and user_id <> p_target
    union all
    select 1 from public.lead_private_klaviyo_contacts where manual_review_by = p_target
  ) then raise exception 'Cross-account dependency'; end if;

  insert into public.consultant_document_archive
    select p_target, 'invoice', i.id, to_jsonb(i), archive_until
      from public.crm_client_invoices i where owner_id = p_target
    union all
    select p_target, 'order', o.id, to_jsonb(o) - 'payment_method_ids' - 'host_request_id' - 'catalogue_request_id',
      archive_until from public.crm_orders o where owner_id = p_target
    union all
    select p_target, 'finance_entry', f.id, to_jsonb(f), archive_until
      from public.crm_finance_entries f where owner_id = p_target
    union all
    select p_target, 'billing_event', b.id, to_jsonb(b), archive_until
      from public.billing_events b where user_id = p_target;

  update public.lead_daily_allocations
    set user_id = null, request_id = null, converted_client_id = null
    where user_id = p_target and revealed_at is not null and released_at is null;
  update public.lead_assignments set user_id = null
    where user_id = p_target and (revealed_at is not null or status <> 'new');

  delete from public.crm_meeting_order_emails where owner_id = p_target;
  delete from public.crm_orders where owner_id = p_target;
  delete from public.crm_meeting_promos where owner_id = p_target;
  delete from public.lead_team_decisions where user_id = p_target;

  delete from auth.users where id = p_target;
  if not found then raise exception 'Auth account missing'; end if;

  update public.consultant_deletions set result = 'deleted', deleted_at = now(),
    attempt = null, lease_until = null, failed_step = null where account_id = p_target;
end
$$;

revoke all on function public.assert_consultant_delete_dependencies() from public, anon, authenticated;
revoke all on function public.claim_consultant_deletion(uuid,uuid,text,text,uuid,boolean) from public, anon, authenticated;
revoke all on function public.finish_consultant_deletion(uuid,uuid) from public, anon, authenticated;
revoke all on function public.consultant_deletion_objects(uuid,uuid) from public, anon, authenticated;
grant execute on function public.claim_consultant_deletion(uuid,uuid,text,text,uuid,boolean),
  public.finish_consultant_deletion(uuid,uuid), public.consultant_deletion_objects(uuid,uuid) to service_role;

create function public.admin_billing_totals(p_since timestamptz)
returns table(month date, revenue numeric)
language sql stable security definer set search_path = '' as $$
  select date_trunc('month', paid_at at time zone 'UTC')::date, coalesce(sum(amount), 0)
  from (
    select b.created_at as paid_at, b.amount from public.billing_events b
      where lower(b.status) in ('paid', 'completed', 'active', 'approved') and b.created_at >= p_since
    union all
    select (a.document->>'created_at')::timestamptz, (a.document->>'amount')::numeric
    from public.consultant_document_archive a
    where a.document_type = 'billing_event'
      and lower(a.document->>'status') in ('paid', 'completed', 'active', 'approved')
      and (a.document->>'created_at')::timestamptz >= p_since
  ) payments group by 1;
$$;
revoke all on function public.admin_billing_totals(timestamptz) from public, anon, authenticated;
grant execute on function public.admin_billing_totals(timestamptz) to service_role;

select cron.schedule('consultant-deletion-retention', '35 3 * * *', $purge$
  delete from public.consultant_document_archive where retain_until <= current_date;
  delete from public.consultant_deletions where deleted_at < now() - interval '1 year';
$purge$);

commit;

