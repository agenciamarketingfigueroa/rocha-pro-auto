-- The sheet supplies balances, not product names, components or listing status.
begin;
create function public.rocha_import_sheet_stock(p_batch jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  previous jsonb;
  merged jsonb;
begin
  perform pg_advisory_xact_lock(723419,2);
  select rows into previous from rocha_private.stock_snapshot where singleton;
  if previous is null or jsonb_typeof(p_batch->'rows') is distinct from 'array'
     or jsonb_array_length(p_batch->'rows') not between 1 and 5000 then
    raise exception 'Missing stock baseline or invalid batch';
  end if;

  -- A missing identity may mean a partial sheet. Removing or reassigning it needs
  -- a reconciled full snapshot via the existing stock importer.
  if exists (
    select r->>'listing_id', r->>'variation_id', r->>'sku', r->>'user_product_id'
      from jsonb_array_elements(previous) r
    except
    select r->>'listing_id', r->>'variation_id', r->>'sku', r->>'user_product_id'
      from jsonb_array_elements(p_batch->'rows') r
  ) then raise exception 'Incomplete stock coverage'; end if;

  select jsonb_agg(
    case when old.row is null then incoming.row
         else old.row || jsonb_build_object('quantity',incoming.row->'quantity') end
    order by old.pos nulls last, incoming.pos
  ) into merged
  from jsonb_array_elements(p_batch->'rows') with ordinality incoming(row,pos)
  left join jsonb_array_elements(previous) with ordinality old(row,pos)
    on old.row->>'listing_id' = incoming.row->>'listing_id'
    and (old.row->>'variation_id') is not distinct from (incoming.row->>'variation_id');

  return public.rocha_import_stock(jsonb_set(p_batch,'{rows}',merged));
end $$;
revoke all on function public.rocha_import_sheet_stock(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_import_sheet_stock(jsonb) to rocha_sales_importer;
notify pgrst, 'reload schema';
commit;
