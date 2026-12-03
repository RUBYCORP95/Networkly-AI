begin;

alter table public.crm_seller_profiles add column delivery_modes jsonb
  check (delivery_modes is null or (jsonb_typeof(delivery_modes) = 'array' and jsonb_array_length(delivery_modes) <= 4));
grant update (delivery_modes) on public.crm_seller_profiles to authenticated;

alter table public.crm_orders add column delivery_method jsonb
  check (delivery_method is null or (
    jsonb_typeof(delivery_method) = 'object'
    and (delivery_method->>'id' in ('pickup', 'home', 'relay', 'grouped')) is true
    and (char_length(btrim(delivery_method->>'label')) between 1 and 80) is true
  ));
grant insert (delivery_method), update (delivery_method) on public.crm_orders to authenticated;

-- Keep the consultant's entire configuration out of order and link snapshots.
create or replace function private.strip_order_payment_profile() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.seller := new.seller - array['payment_links', 'delivery_modes'];
  return new;
end;
$$;

commit;
