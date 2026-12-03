begin;

alter table public.crm_seller_profiles
  drop constraint crm_seller_profiles_delivery_modes_check,
  add constraint crm_seller_profiles_delivery_modes_check
    check (delivery_modes is null or (jsonb_typeof(delivery_modes) = 'array' and jsonb_array_length(delivery_modes) <= 24));

alter table public.crm_orders
  drop constraint crm_orders_delivery_method_check,
  add constraint crm_orders_delivery_method_check
    check (delivery_method is null or (
      jsonb_typeof(delivery_method) = 'object'
      and ((delivery_method->>'id' in ('pickup', 'home', 'relay', 'grouped'))
        or (delivery_method->>'id' ~ '^custom-[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$')) is true
      and (char_length(btrim(delivery_method->>'label')) between 1 and 80) is true
    ));

commit;
