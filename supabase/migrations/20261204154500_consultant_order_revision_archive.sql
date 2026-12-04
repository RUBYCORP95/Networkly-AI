begin;

create or replace function public.assert_consultant_delete_dependencies() returns void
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
      'private.crm_order_changes|crm_orders|FOREIGN KEY (order_id) REFERENCES crm_orders(id) ON DELETE CASCADE',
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

create or replace function public.finish_consultant_deletion(p_target uuid, p_attempt uuid)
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
    select p_target, 'order', o.id, to_jsonb(o) - 'payment_method_ids' - 'host_request_id' - 'catalogue_request_id' ||
      jsonb_build_object('revisions', coalesce((
        select jsonb_agg(jsonb_build_object('changed_at', revision.changed_at, 'changes', revision.changes) order by revision.id)
        from private.crm_order_changes revision where revision.order_id = o.id
      ), '[]'::jsonb)),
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

commit;
