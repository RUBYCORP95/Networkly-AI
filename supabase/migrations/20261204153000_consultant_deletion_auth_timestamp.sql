begin;

-- GoTrue expects a finite timestamp when reading a blocked account for a retry.
create or replace function public.claim_consultant_deletion(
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

  update auth.users set banned_until = now() + interval '100 years' where id = p_target;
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

commit;
