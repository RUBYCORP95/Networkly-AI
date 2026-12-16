begin;

create or replace function public.import_consultant_stock(actor uuid, entries jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item record;
  match_id uuid;
  item_key text;
  keys text[] := array[]::text[];
  matches uuid[];
  catalog_name text;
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
    if item.source_row is null or item.source_row not between 2 and 5000
      or char_length(btrim(coalesce(item.reference,''))) not between 1 and 80
      or item.quantity is null or item.quantity not between 0 and 9999999 then
      raise exception 'stock_import_invalid' using detail = coalesce(item.source_row::text,'');
    end if;

    item_key := lower(btrim(item.reference));
    if item_key = any(keys) then
      raise exception 'stock_import_duplicate' using detail = item.source_row::text;
    end if;
    keys := array_append(keys, item_key);

    select case when count(*) = 1 then min(btrim(p.title)) end into catalog_name
    from public.public_catalogue_products p
    where p.visible and p.verified and lower(btrim(p.reference)) = item_key;
    if coalesce(char_length(catalog_name),0) not between 1 and 120 then
      raise exception 'stock_import_catalogue' using detail = item.source_row::text;
    end if;

    select array(
      select s.id from public.consultant_stock_items s
      where s.owner_id = actor and lower(btrim(s.reference)) = item_key
      order by s.id for update of s
    ) into matches;

    if cardinality(matches) > 1 then
      raise exception 'stock_import_ambiguous' using detail = item.source_row::text;
    end if;

    match_id := matches[1];
    if match_id is null then
      insert into public.consultant_stock_items(owner_id, product_name, reference, quantity, shared)
      values (actor, catalog_name, btrim(item.reference), item.quantity, false);
      added := added + 1;
    else
      update public.consultant_stock_items s
      set quantity = item.quantity, product_name = catalog_name, revision = s.revision + 1
      where s.id = match_id and (
        s.quantity is distinct from item.quantity or s.product_name is distinct from catalog_name
      );
      if found then changed := changed + 1;
      else unchanged := unchanged + 1;
      end if;
    end if;
  end loop;

  return jsonb_build_object('added',added,'changed',changed,'unchanged',unchanged);
end;
$$;

revoke all on function public.import_consultant_stock(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.import_consultant_stock(uuid,jsonb) to service_role;

commit;

