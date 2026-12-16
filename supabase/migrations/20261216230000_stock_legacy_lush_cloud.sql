begin;

-- Keep legacy stock separate from products offered for public sale.
create or replace view public.stock_import_products with (security_invoker = true) as
select id, reference, title, format
from public.public_catalogue_products
where (visible and verified)
   or (reference in ('SBM001','SBM002','SBM003','SBM004','SBM005') and title ilike 'LUSH CLOUD%');

revoke all on public.stock_import_products from public, anon, authenticated;
grant select on public.stock_import_products to service_role;

create or replace function public.import_consultant_stock(actor uuid, entries jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item record;
  match_id uuid;
  item_key text;
  keys text[] := array[]::text[];
  matches uuid[];
  catalog_name text;
  catalog_count integer;
  resolved_ref text;
  short_ref text;
  perfume text;
  is_tester boolean;
  small_size boolean;
  reason text;
  skipped jsonb[] := '{}';
  added integer := 0;
  changed integer := 0;
  unchanged integer := 0;
begin
  if actor is null or coalesce(jsonb_typeof(entries),'null') <> 'array' then
    raise exception 'stock_import_invalid';
  end if;
  if jsonb_array_length(entries) not between 1 and 2000 then
    raise exception 'stock_import_invalid';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('consultant_stock_import:' || actor::text, 0));

  for item in select * from jsonb_to_recordset(entries) as r(
    source_row integer, reference text, quantity integer
  ) loop
    item_key := lower(btrim(item.reference));
    reason := null;
    if item.source_row is null or item.source_row not between 2 and 5000 then
      raise exception 'stock_import_invalid';
    elsif coalesce(char_length(item_key),0) not between 1 and 80 then
      reason := 'reference';
    elsif item.quantity is null or item.quantity not between 0 and 9999999 then
      reason := 'quantity';
    else
      -- Exact catalogue codes take precedence over shorthand.
      short_ref := null;
      select count(*), min(btrim(p.title)), min(btrim(p.reference))
      into catalog_count, catalog_name, resolved_ref
      from public.stock_import_products p
      where lower(btrim(p.reference)) = item_key;
      if catalog_count = 0 and item_key ~ '^(t?[0-9]{3}|3[1-9][0-9]{2})$' then
        is_tester := left(item_key, 1) = 't';
        small_size := left(item_key, 1) = '3';
        perfume := case when is_tester then substr(item_key, 2)
                        when small_size then lpad(substr(item_key, 2), 3, '0')
                        else item_key end;
        select count(*), min(btrim(p.title)), min(btrim(p.reference))
        into catalog_count, catalog_name, resolved_ref
        from public.public_catalogue_products p
        where p.visible and p.verified and p.title = 'Olfazeta n°' || perfume
          and case when small_size then p.format = '30 ml'
                   else p.format in ('50 ml','70 ml') end;
        if is_tester and catalog_count = 1 then
          resolved_ref := upper(item_key);
          catalog_name := 'Testeur ' || catalog_name;
        end if;
      end if;
      if catalog_count = 0 then
        reason := 'unknown';
      elsif catalog_count > 1 then
        reason := 'catalogue';
      elsif coalesce(char_length(catalog_name),0) not between 1 and 120 then
        reason := 'title';
      elsif lower(resolved_ref) = any(keys) then
        reason := 'duplicate';
      else
        item_key := lower(resolved_ref);
        -- Match a pre-existing manually entered short code as well.
        if catalog_name ~ '^Olfazeta n°[0-9]{3}$' and item_key ~ '^[0-9]{3,4}[a-z]$' then
          short_ref := left(item_key, -1);
          if exists (select from public.public_catalogue_products p where p.visible and p.verified
            and lower(btrim(p.reference)) = short_ref) then short_ref := null; end if;
        end if;
        select array(
          select s.id from public.consultant_stock_items s
          where s.owner_id = actor and lower(btrim(s.reference)) in (item_key, short_ref)
          order by s.id for update of s
        ) into matches;
        if cardinality(matches) > 1 then reason := 'ambiguous'; end if;
      end if;
    end if;

    if reason is not null then
      skipped := array_append(skipped, jsonb_build_object(
        'line', item.source_row, 'reference', item.reference, 'reason', reason
      ));
      continue;
    end if;
    keys := array_append(keys, item_key);
    match_id := matches[1];
    if match_id is null then
      insert into public.consultant_stock_items(owner_id, product_name, reference, quantity, shared)
      values (actor, catalog_name, resolved_ref, item.quantity, false);
      added := added + 1;
    else
      update public.consultant_stock_items s
      set reference = resolved_ref, quantity = item.quantity, product_name = catalog_name, revision = s.revision + 1
      where s.id = match_id and (
        s.reference is distinct from resolved_ref or s.quantity is distinct from item.quantity or s.product_name is distinct from catalog_name
      );
      if found then changed := changed + 1;
      else unchanged := unchanged + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('added',added,'changed',changed,'unchanged',unchanged,'skipped',skipped);
end;
$$;

revoke all on function public.import_consultant_stock(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_consultant_stock(uuid,jsonb) to service_role;

commit;
