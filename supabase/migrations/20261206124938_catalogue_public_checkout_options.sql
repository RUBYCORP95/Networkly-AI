begin;

grant insert (owner_id,day,orders), update (orders) on public.public_catalogue_daily to service_role;

create function public.checkout_public_catalogue_order(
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
  discount_bp integer;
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
      select p.discount_bp into discount_bp from public.public_catalogue_promos p
      where p.code = code_input and p.active for share;
      if discount_bp is null then return jsonb_build_object('error','promo'); end if;
      savings := round(subtotal::numeric * discount_bp / 10000)::integer;
    end if;
    total := subtotal - savings + shipping;
    if submission is null then
      return jsonb_build_object('subtotal',subtotal,'shipping',shipping,'savings',savings,'total',total);
    end if;
    if expected_total is distinct from total then return jsonb_build_object('error','price'); end if;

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
      catalogue_request_id,delivery_address,delivery_method,payment_method_ids,order_discount)
    values(config.owner_id,customer,'Commande via Mon catalogue',subtotal-savings,shipping,lines,'client',
      to_jsonb(seller) - array['owner_id','payment_links','delivery_modes'],submission,destination,
      jsonb_build_object('id',delivery_input,'label',delivery->>'label'),
      case when payment_input is null then array[]::text[] else array[payment_input] end,
      case when discount_bp is not null then jsonb_build_object('type','percent','amount',discount_bp,'applied_cents',savings) end)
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
    'payment_due',payment_due,'payment',payment,'payment_index',payment_index);
end;
$$;
revoke all on function public.checkout_public_catalogue_order(uuid,jsonb,text,text,text,uuid,integer,jsonb,text)
  from public,anon,authenticated;
grant execute on function public.checkout_public_catalogue_order(uuid,jsonb,text,text,text,uuid,integer,jsonb,text)
  to service_role;

create function public.claim_catalogue_customer_emails()
returns setof public.crm_orders language sql security invoker set search_path = '' as $$
  update public.crm_orders o
    set email_state = 'sending', email_attempts = o.email_attempts + 1,
        email_next_at = now() + interval '5 minutes'
  from (
    select id from public.crm_orders where catalogue_request_id is not null and not manual_email_only
      and email_state in ('queued','sending') and email_next_at <= now() and email_attempts < 3
    order by email_next_at,id limit 10 for update skip locked
  ) job
  where o.id = job.id returning o.*;
$$;
revoke all on function public.claim_catalogue_customer_emails() from public,anon,authenticated;
grant execute on function public.claim_catalogue_customer_emails() to service_role;

commit;
