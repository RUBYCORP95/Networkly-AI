begin;

set local lock_timeout = '5s';

create table public.consultant_stock_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  product_name text not null check (char_length(btrim(product_name)) between 1 and 120),
  reference text not null default '' check (char_length(reference) <= 80),
  quantity integer not null check (quantity between 0 and 9999999),
  shared boolean not null default false,
  revision integer not null default 1 check (revision > 0)
);

create index consultant_stock_items_owner_idx on public.consultant_stock_items(owner_id);

create table public.consultant_stock_requests (
  id uuid primary key default gen_random_uuid(),
  stock_id uuid not null references public.consultant_stock_items(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null check (quantity between 1 and 9999999),
  message text not null default '' check (char_length(message) <= 500),
  response text not null default '' check (char_length(response) <= 500),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled')),
  created_at timestamptz not null default now(),
  check (requester_id <> owner_id)
);

create unique index consultant_stock_requests_pending_idx
  on public.consultant_stock_requests(stock_id,requester_id) where status = 'pending';
create index consultant_stock_requests_requester_idx on public.consultant_stock_requests(requester_id,created_at desc);
create index consultant_stock_requests_owner_idx on public.consultant_stock_requests(owner_id,created_at desc);

alter table public.consultant_stock_items enable row level security;
alter table public.consultant_stock_requests enable row level security;

create view public.consultant_team_stock with (security_invoker = true) as
select s.id, s.owner_id, s.product_name, s.reference, s.quantity,
       coalesce(nullif(btrim(m.applicant_name),''),'Consultant TESAMI') as owner_name
from public.consultant_stock_items s
join public.profiles p on p.id = s.owner_id
left join public.lead_team_memberships m on m.user_id = s.owner_id
where s.shared and s.quantity > 0 and p.account_status is distinct from 'suspended'
  and (p.is_admin or m.status = 'verified');

revoke all on public.consultant_stock_items, public.consultant_stock_requests, public.consultant_team_stock
  from public,anon,authenticated;
grant select, insert on public.consultant_stock_items to service_role;
grant update(quantity,shared,revision) on public.consultant_stock_items to service_role;
grant select, insert on public.consultant_stock_requests to service_role;
grant update(status,response) on public.consultant_stock_requests to service_role;
grant select on public.consultant_team_stock to service_role;

create function public.request_consultant_stock(
  requester uuid, item_id uuid, requested_quantity integer, request_message text
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  holder uuid;
begin
  if requester is null or requested_quantity is null or requested_quantity not between 1 and 9999999
    or coalesce(char_length(request_message),0) > 500 then
    return 'invalid';
  end if;

  select s.owner_id into holder
  from public.consultant_stock_items s
  where s.id = item_id and s.owner_id <> requester and s.shared and s.quantity >= requested_quantity
    and exists (select 1 from public.consultant_team_stock v where v.id = s.id)
  for share of s;
  if not found then return 'unavailable'; end if;

  insert into public.consultant_stock_requests(stock_id, requester_id, owner_id, quantity, message)
  values (item_id, requester, holder, requested_quantity, coalesce(request_message,''))
  on conflict (stock_id,requester_id) where status = 'pending' do nothing;
  return case when found then 'requested' else 'duplicate' end;
end;
$$;

revoke all on function public.request_consultant_stock(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.request_consultant_stock(uuid,uuid,integer,text) to service_role;

-- Le catalogue public applique sa disponibilité propre et ses règles de commande.
create or replace function public.checkout_public_catalogue(
  catalogue uuid, context_token uuid, cart jsonb, code_input text, mode_input text, submission uuid,
  expected_total integer, customer_data jsonb, destination text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config public.public_catalogues%rowtype;
  host public.crm_host_sessions%rowtype;
  meeting_promo public.crm_meeting_promos%rowtype;
  seller_snapshot jsonb;
  shipping integer;
  delivery_mode text;
  customer uuid;
  lines jsonb;
  subtotal bigint;
  discount_bp integer;
  savings integer := 0;
  existing_order uuid;
begin
  select c.* into config from public.public_catalogues c
    join public.profiles p on p.id = c.owner_id
    where c.id = catalogue and c.enabled and (
      p.is_admin is true or (p.account_status is distinct from 'suspended' and exists (
        select 1 from public.lead_team_memberships m where m.user_id = c.owner_id and m.status = 'verified'
      ))) for share of c,p;
  if not found then return jsonb_build_object('error','catalogue'); end if;

  if submission is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(config.owner_id::text || ':order:' || submission::text,0));
    select o.id into existing_order from public.crm_orders o where o.owner_id = config.owner_id
      and o.catalogue_request_id = submission;
    if found then return jsonb_build_object('submitted',true); end if;
  end if;

  select to_jsonb(s) - 'owner_id' - 'payment_links' into seller_snapshot
    from public.crm_seller_profiles s where s.owner_id = config.owner_id;
  if not found then return jsonb_build_object('error','catalogue'); end if;

  shipping := config.shipping_cents;
  if context_token is not null then
    select h.* into host from public.crm_host_sessions h where h.order_token = context_token
      and h.owner_id = config.owner_id and h.status = 'active' and (h.kind = 'meeting' or
      (now() at time zone 'Europe/Paris')::date between h.starts_on and h.ends_on) for share;
    if not found then return jsonb_build_object('error','context'); end if;
    shipping := host.shipping_cents;
    if host.kind = 'meeting' then
      if mode_input is null or mode_input not in ('grouped','individual') then
        return jsonb_build_object('error','delivery');
      end if;
      delivery_mode := mode_input;
      shipping := private.meeting_shipping_rate(host,delivery_mode);
    end if;
  end if;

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
    if host.kind = 'meeting' then
      select p.* into meeting_promo from public.crm_meeting_promos p
      where p.owner_id = config.owner_id and p.session_id = host.id and p.code = code_input and p.active for update;
      if found then
        if meeting_promo.max_uses is not null and
          (select count(*) from public.crm_orders o where o.meeting_promo_id = meeting_promo.id) >= meeting_promo.max_uses then
          return jsonb_build_object('error','promo');
        end if;
        discount_bp := meeting_promo.discount_bp;
      end if;
    end if;
    if discount_bp is null then
      select p.discount_bp into discount_bp from public.public_catalogue_promos p
      where p.code = code_input and p.active for share;
    end if;
    if discount_bp is null then return jsonb_build_object('error','promo'); end if;
    savings := round(subtotal::numeric * discount_bp / 10000)::integer;
  end if;

  if submission is null then
    return jsonb_build_object('subtotal',subtotal,'shipping',shipping,'savings',savings,'total',subtotal-savings+shipping);
  end if;
  if expected_total is distinct from subtotal - savings + shipping then
    return jsonb_build_object('error','price');
  end if;
  if delivery_mode = 'grouped' then
    destination := null;
  elsif destination is null or char_length(btrim(destination)) not between 5 and 500 then
    return jsonb_build_object('error','delivery');
  end if;

  customer := private.resolve_crm_public_customer(config.owner_id,customer_data->>'first_name',
    customer_data->>'last_name',customer_data->>'customer_email',customer_data->>'customer_phone',
    (customer_data->>'customer_birth')::date);
  perform 1 from public.crm_clients c where c.id = customer and c.owner_id = config.owner_id
    and c.archived_at is null for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'Catalogue customer unavailable';
  end if;

  insert into public.crm_orders(owner_id,client_id,details,total_cents,shipping_cents,items,source,seller,
    host_session_id,catalogue_request_id,manual_email_only,delivery_address,meeting_delivery_mode,meeting_promo_id,order_discount)
  values(config.owner_id,customer,'Commande via Mon catalogue',subtotal-savings,shipping,lines,'client',seller_snapshot,
    host.id,submission,true,destination,delivery_mode,meeting_promo.id,
    case when discount_bp is not null then jsonb_build_object('type','percent','amount',discount_bp,'applied_cents',savings) end);
  insert into public.public_catalogue_daily(owner_id,day,orders)
  values(config.owner_id,(now() at time zone 'Europe/Paris')::date,1)
  on conflict (owner_id,day) do update set orders = public.public_catalogue_daily.orders + 1;
  return jsonb_build_object('submitted',true);
end;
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
