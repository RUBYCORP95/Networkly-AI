begin;

create function public.import_consultant_stock(actor uuid, entries jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  item record;
  match_id uuid;
  item_key text;
  keys text[] := array[]::text[];
  matches uuid[];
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
    source_row integer, product_name text, reference text, quantity integer, shared boolean
  ) loop
    if item.source_row is null or item.source_row not between 2 and 5000
      or coalesce(char_length(btrim(item.product_name)),0) not between 1 and 120
      or char_length(coalesce(item.reference,'')) > 80
      or item.quantity is null or item.quantity not between 0 and 9999999 then
      raise exception 'stock_import_invalid' using detail = coalesce(item.source_row::text,'');
    end if;

    item_key := case when btrim(coalesce(item.reference,'')) <> ''
      then 'ref:' || lower(btrim(item.reference))
      else 'name:' || lower(btrim(item.product_name)) end;
    if item_key = any(keys) then
      raise exception 'stock_import_duplicate' using detail = item.source_row::text;
    end if;
    keys := array_append(keys, item_key);

    select array(
      select s.id from public.consultant_stock_items s
      where s.owner_id = actor and (
        (item_key like 'ref:%' and lower(btrim(s.reference)) = substring(item_key from 5))
        or (item_key like 'name:%' and btrim(s.reference) = '' and lower(btrim(s.product_name)) = substring(item_key from 6))
      )
      order by s.id for update of s
    ) into matches;

    if cardinality(matches) > 1 then
      raise exception 'stock_import_ambiguous' using detail = item.source_row::text;
    end if;

    match_id := matches[1];
    if match_id is null then
      insert into public.consultant_stock_items(owner_id, product_name, reference, quantity, shared)
      values (actor, btrim(item.product_name), btrim(coalesce(item.reference,'')), item.quantity, coalesce(item.shared,false));
      added := added + 1;
    else
      update public.consultant_stock_items s
      set quantity = item.quantity, shared = coalesce(item.shared,s.shared), revision = s.revision + 1
      where s.id = match_id and (
        s.quantity is distinct from item.quantity or s.shared is distinct from coalesce(item.shared,s.shared)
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
