begin;

alter table public.crm_seller_profiles
  drop constraint crm_seller_profiles_payment_links_check,
  add constraint crm_seller_profiles_payment_links_check
    check (jsonb_typeof(payment_links) = 'array' and jsonb_array_length(payment_links) <= 50);

alter table public.crm_orders
  add column payment_method_ids text[] check (cardinality(payment_method_ids) <= 50),
  add column product_refund_cents integer not null default 0
    check (product_refund_cents between 0 and coalesce(total_cents, 0));

grant insert (payment_method_ids), update (payment_method_ids, product_refund_cents)
  on public.crm_orders to authenticated;

-- Seller snapshots also travel with order documents. Payment instructions belong
-- in the consultant profile and are selected separately when an email is composed.
create function private.strip_order_payment_profile() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.seller := new.seller - 'payment_links';
  return new;
end;
$$;

revoke all on function private.strip_order_payment_profile() from public, anon, authenticated;
create trigger zz_strip_order_payment_profile
  before insert or update of seller, status on public.crm_orders
  for each row execute function private.strip_order_payment_profile();

create trigger zz_strip_order_link_payment_profile
  before insert or update of seller on public.crm_order_links
  for each row execute function private.strip_order_payment_profile();

create index crm_orders_product_sales_date on public.crm_orders (owner_id, order_date desc, id)
  where payment_status = 'paid' and status <> 'cancelled';
create index crm_orders_client_product_sales_date on public.crm_orders (owner_id, client_id, order_date desc, id)
  where payment_status = 'paid' and status <> 'cancelled';

commit;
