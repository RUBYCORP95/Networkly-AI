begin;

create table public.crm_catalogue_promos (
  owner_id uuid not null default auth.uid() references public.public_catalogues(owner_id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9_-]{2,29}$'),
  discount_bp integer check (discount_bp between 1 and 10000),
  min_subtotal_cents integer not null default 0 check (min_subtotal_cents between 0 and 99999999),
  product_id bigint references public.public_catalogue_products(id),
  qualifying_product_id bigint references public.public_catalogue_products(id),
  active boolean not null default true,
  primary key (owner_id,code),
  check ((discount_bp is not null and qualifying_product_id is null) or
    (discount_bp is null and product_id is not null))
);

create index crm_catalogue_promos_product_idx on public.crm_catalogue_promos (product_id)
  where product_id is not null;
create index crm_catalogue_promos_qualifying_product_idx on public.crm_catalogue_promos (qualifying_product_id)
  where qualifying_product_id is not null;

alter table public.crm_catalogue_promos enable row level security;
revoke all on public.crm_catalogue_promos from public, anon, authenticated, service_role;
grant select, insert (code,discount_bp,min_subtotal_cents,product_id,qualifying_product_id), update (active)
  on public.crm_catalogue_promos to authenticated;
grant select, update (active) on public.crm_catalogue_promos to service_role;

create policy manage_own_catalogue_promos on public.crm_catalogue_promos to authenticated
  using (owner_id = (select auth.uid()) and (select private.can_manage_travelling_cases()))
  with check (owner_id = (select auth.uid()) and (select private.can_manage_travelling_cases()));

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
      'crm_catalogue_promos|public_catalogues|FOREIGN KEY (owner_id) REFERENCES public_catalogues(owner_id) ON DELETE CASCADE',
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

create or replace function public.checkout_public_catalogue_order(
  catalogue uuid, cart jsonb, code_input text, delivery_input text, payment_input text,
  submission uuid, expected_total integer, customer_data jsonb, destination text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  config public.public_catalogues%rowtype;
  seller public.crm_seller_profiles%rowtype;
  saved_order public.crm_orders%rowtype;
  delivery jsonb;
  shipping integer;
  customer uuid;
  lines jsonb;
  subtotal bigint;
  offer public.crm_catalogue_promos%rowtype;
  discount_bp integer;
  discount_base bigint;
  saved_discount jsonb;
  gift_name text;
  savings integer := 0;
  total integer;
  methods jsonb;
  payment jsonb;
  payment_index bigint;
  payment_due boolean;
begin
  select c.* into config from public.public_catalogues c
    join public.profiles p on p.id = c.owner_id
    where c.id = catalogue and c.enabled and (
      p.is_admin is true or (p.account_status is distinct from 'suspended' and exists (
        select 1 from public.lead_team_memberships m where m.user_id = c.owner_id and m.status = 'verified'
      ))) for share of c,p;
  if not found then return jsonb_build_object('error','catalogue'); end if;

  if submission is not null then
    perform pg_advisory_xact_lock(hashtextextended(config.owner_id::text || ':order:' || submission::text,0));
    select o.* into saved_order from public.crm_orders o where o.owner_id = config.owner_id
      and o.catalogue_request_id = submission;
  end if;

  select s.* into seller from public.crm_seller_profiles s where s.owner_id = config.owner_id for share;
  if not found then return jsonb_build_object('error','catalogue'); end if;

  if submission is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id',coalesce(m.value->>'id','legacy:' || (m.position - 1)),
      'position',m.position - 1,'entry',m.value) order by m.position),'[]'::jsonb) into methods
    from jsonb_array_elements(coalesce(seller.payment_links,'[]'::jsonb)) with ordinality as m(value,position)
    where coalesce(m.value->'active','true'::jsonb) = 'true'::jsonb and nullif(btrim(m.value->>'label'),'') is not null;
  end if;

  if saved_order.id is null then
    if seller.delivery_modes is null and delivery_input = 'home' then
      delivery := jsonb_build_object('id','home','label','Livraison à domicile','cents',config.shipping_cents);
    elsif delivery_input in ('pickup','home','relay','grouped') or
        delivery_input ~ '^custom-[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' then
      select d.value into delivery from jsonb_array_elements(coalesce(seller.delivery_modes,'[]'::jsonb)) as d(value)
      where d.value->>'id' = delivery_input and coalesce(d.value->'active','true'::jsonb) is distinct from 'false'::jsonb
        and char_length(btrim(d.value->>'label')) between 1 and 80
        and jsonb_typeof(d.value->'cents') = 'number' and d.value->>'cents' ~ '^[0-9]{1,8}$';
    end if;
    if delivery is null then return jsonb_build_object('error','delivery'); end if;
    shipping := (delivery->>'cents')::integer;

    if cart is null or jsonb_typeof(cart) <> 'array' or jsonb_array_length(cart) not between 1 and 20 then
      return jsonb_build_object('error','cart');
    end if;
    with products as (
      select p.*, x.quantity from jsonb_to_recordset(cart) as x(id bigint, quantity integer)
      join public.public_catalogue_products p on p.id = x.id
      where p.verified and p.visible and p.available and x.quantity between 1 and 999
      order by p.id for share of p
    )
    select jsonb_agg(jsonb_build_object('id',id::text,'handle','tesami-catalogue','title',title,
        'format',format,'reference',reference,'unit_cents',unit_cents,'quantity',quantity) order by id),
      sum(unit_cents::bigint * quantity)
    into lines,subtotal from products
    having count(distinct id) = jsonb_array_length(cart);
    if subtotal is null or subtotal > 99999999 then return jsonb_build_object('error','cart'); end if;

    if code_input <> '' then
      select p.* into offer from public.crm_catalogue_promos p
      where p.owner_id = config.owner_id and p.code = code_input for share;
      if found then
        if not offer.active then return jsonb_build_object('error','promo'); end if;
        if subtotal < offer.min_subtotal_cents then
          return jsonb_build_object('error','promo_minimum','minimum',offer.min_subtotal_cents);
        end if;
        discount_bp := offer.discount_bp;

        if discount_bp is null then
          if offer.qualifying_product_id is not null and not exists (
            select 1 from jsonb_array_elements(lines) as item
            where item->>'id' = offer.qualifying_product_id::text
          ) then return jsonb_build_object('error','promo_product'); end if;

          select left(concat_ws(' · ', p.title, nullif(p.format,''), p.reference),220)
          into gift_name from public.public_catalogue_products p
          where p.id = offer.product_id and p.verified and p.visible and p.available for share;
          if gift_name is null then return jsonb_build_object('error','promo_gift'); end if;
        end if;
      else
        select p.discount_bp into discount_bp from public.public_catalogue_promos p
        where p.code = code_input and p.active for share;
        if discount_bp is null then return jsonb_build_object('error','promo'); end if;
      end if;

      if discount_bp is not null then
        if offer.product_id is null then
          savings := round(subtotal::numeric * discount_bp / 10000)::integer;
          saved_discount := jsonb_build_object('type','percent','amount',discount_bp,'applied_cents',savings);
        else
          select (item->>'unit_cents')::bigint * (item->>'quantity')::integer into discount_base
          from jsonb_array_elements(lines) as item where item->>'id' = offer.product_id::text;
          if discount_base is null then return jsonb_build_object('error','promo_product'); end if;

          savings := round(discount_base::numeric * discount_bp / 10000)::integer;
          select jsonb_agg(case when item->>'id' = offer.product_id::text
            then item || jsonb_build_object('discount',jsonb_build_object('type','percent','amount',discount_bp))
            else item end order by position) into lines
          from jsonb_array_elements(lines) with ordinality as x(item,position);
        end if;
      end if;
    end if;
    total := subtotal - savings + shipping;
    if submission is null then
      return jsonb_build_object('subtotal',subtotal,'shipping',shipping,'savings',savings,'total',total,
        'gift',gift_name,'giftId',case when gift_name is not null then offer.product_id::text end);
    end if;
    if expected_total is distinct from total or (customer_data->>'expected_gift') is distinct from
        (case when gift_name is not null then offer.product_id::text end) then
      return jsonb_build_object('error','price');
    end if;

    destination := nullif(btrim(destination),'');
    if delivery_input in ('pickup','grouped') then
      destination := null;
    elsif char_length(destination) > 500 or
        (delivery_input in ('home','relay') and coalesce(char_length(destination),0) < 5) then
      return jsonb_build_object('error','delivery');
    end if;
    if total = 0 then
      payment_input := null;
    elsif (payment_input is not null or jsonb_array_length(methods) > 0) and
        not exists (select 1 from jsonb_array_elements(methods) m where m->>'id' = payment_input) then
      return jsonb_build_object('error','payment');
    end if;

    customer := private.resolve_crm_public_customer(config.owner_id,customer_data->>'first_name',
      customer_data->>'last_name',customer_data->>'customer_email',customer_data->>'customer_phone',
      (customer_data->>'customer_birth')::date);
    perform 1 from public.crm_clients c where c.id = customer and c.owner_id = config.owner_id
      and c.archived_at is null for share;
    if not found then raise exception using errcode = 'P0001', message = 'Catalogue customer unavailable'; end if;

    insert into public.crm_orders(owner_id,client_id,details,total_cents,shipping_cents,items,source,seller,
      catalogue_request_id,delivery_address,delivery_method,payment_method_ids,order_discount,gift_product,gift_quantity)
    values(config.owner_id,customer,'Commande via Mon catalogue',subtotal-savings,shipping,lines,'client',
      to_jsonb(seller) - array['owner_id','payment_links','delivery_modes'],submission,destination,
      jsonb_build_object('id',delivery_input,'label',delivery->>'label'),
      case when payment_input is null then array[]::text[] else array[payment_input] end,
      saved_discount,gift_name,case when gift_name is not null then 1 end)
    returning * into saved_order;

    -- Send the receipt to the address supplied for this order, without changing the saved CRM contact.
    update public.crm_orders o set buyer = jsonb_build_object(
      'name',concat_ws(' ',customer_data->>'first_name',customer_data->>'last_name'),
      'email',customer_data->>'customer_email','phone',nullif(customer_data->>'customer_phone','')),
      email_state = 'queued', email_next_at = now()
    where o.id = saved_order.id;

    insert into public.public_catalogue_daily(owner_id,day,orders)
    values(config.owner_id,(now() at time zone 'Europe/Paris')::date,1)
    on conflict (owner_id,day) do update set orders = public.public_catalogue_daily.orders + 1;
  end if;

  total := saved_order.total_cents + saved_order.shipping_cents;
  payment_due := total > 0 and saved_order.payment_status <> 'paid' and saved_order.status <> 'cancelled';
  if payment_due then
    select m->'entry', (m->>'position')::bigint into payment,payment_index
    from jsonb_array_elements(methods) m where m->>'id' = saved_order.payment_method_ids[1] limit 1;
  end if;
  return jsonb_build_object('submitted',true,'number',saved_order.order_number,'total',total,
    'payment_due',payment_due,'payment',payment,'payment_index',payment_index,'gift',saved_order.gift_product);
end;
$$;

commit;
