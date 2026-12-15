-- Independent, atomic marketplace stock snapshot. Apply separately after 001.
begin;
create table rocha_private.stock_snapshot (
  singleton boolean primary key default true check(singleton),
  observed_at timestamptz not null,
  fingerprint text not null,
  rows jsonb not null check(jsonb_typeof(rows)='array'),
  imported_at timestamptz not null default clock_timestamp()
);
alter table rocha_private.stock_snapshot enable row level security;
revoke all on rocha_private.stock_snapshot from public, anon, authenticated, service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_import_stock(p_batch jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb; part jsonb; observed timestamptz; fingerprint text; previous rocha_private.stock_snapshot%rowtype;
begin
  if jsonb_typeof(p_batch) <> 'object' or (select count(*) from jsonb_object_keys(p_batch)) <> 4
    or not (p_batch ?& array['version','source','observed_at','rows']) or p_batch->>'version' is distinct from '1'
    or p_batch->>'source' is distinct from 'mercado_livre' or jsonb_typeof(p_batch->'rows') <> 'array'
    or coalesce(p_batch->>'observed_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
    then raise exception 'Invalid stock batch'; end if;
  if jsonb_array_length(p_batch->'rows') not between 1 and 5000 then raise exception 'Invalid stock count'; end if;
  observed := (p_batch->>'observed_at')::timestamptz;
  if observed > clock_timestamp()+interval '5 minutes' then raise exception 'Future observation'; end if;
  for r in select value from jsonb_array_elements(p_batch->'rows') loop
    if jsonb_typeof(r)<>'object' or (select count(*) from jsonb_object_keys(r))<>7
      or not (r ?& array['listing_id','variation_id','sku','product','quantity','status','components'])
      or jsonb_typeof(r->'listing_id')<>'string' or coalesce(r->>'listing_id','') !~ '^MLB[0-9]+$'
      or (r->'variation_id'<>'null'::jsonb and (jsonb_typeof(r->'variation_id')<>'string' or coalesce(r->>'variation_id','') !~ '^[0-9]{1,40}$'))
      or jsonb_typeof(r->'sku')<>'string' or length(btrim(r->>'sku')) not between 1 and 120
      or jsonb_typeof(r->'product')<>'string' or length(btrim(r->>'product')) not between 1 and 300
      or (r->'quantity'<>'null'::jsonb and (jsonb_typeof(r->'quantity')<>'number' or coalesce(r->>'quantity','') !~ '^(0|[1-9][0-9]{0,8})$'))
      or coalesce(r->>'status','') not in ('active','paused','closed','unknown')
      or (r->'components'<>'null'::jsonb and jsonb_typeof(r->'components')<>'array') then raise exception 'Invalid stock row'; end if;
    if r->'components'<>'null'::jsonb then
      if jsonb_array_length(r->'components')>100 then raise exception 'Too many components'; end if;
      for part in select value from jsonb_array_elements(r->'components') loop
        if jsonb_typeof(part)<>'object' or (select count(*) from jsonb_object_keys(part))<>3
          or not (part ?& array['code','name','quantity'])
          or jsonb_typeof(part->'code')<>'string' or length(btrim(part->>'code')) not between 1 and 120
          or jsonb_typeof(part->'name')<>'string' or length(btrim(part->>'name')) not between 1 and 300
          or jsonb_typeof(part->'quantity')<>'number' or coalesce(part->>'quantity','') !~ '^[1-9][0-9]{0,5}$'
          then raise exception 'Invalid component'; end if;
      end loop;
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_batch->'rows') item group by item->>'listing_id',coalesce(item->>'variation_id','') having count(*)>1) then raise exception 'Duplicate listing'; end if;
  perform pg_advisory_xact_lock(723419,2);
  select * into previous from rocha_private.stock_snapshot where singleton=true;
  fingerprint := encode(sha256(convert_to(p_batch::text,'UTF8')),'hex');
  if previous.fingerprint=fingerprint then return jsonb_build_object('applied',0,'replayed',true); end if;
  if previous.observed_at>observed then raise exception 'Stale stock snapshot'; end if;
  if previous.observed_at=observed then raise exception 'Conflicting stock observation'; end if;
  insert into rocha_private.stock_snapshot(singleton,observed_at,fingerprint,rows) values(true,observed,fingerprint,p_batch->'rows')
  on conflict(singleton) do update set observed_at=excluded.observed_at,fingerprint=excluded.fingerprint,rows=excluded.rows,imported_at=clock_timestamp();
  return jsonb_build_object('applied',jsonb_array_length(p_batch->'rows'),'replayed',false);
end $$;

create function public.rocha_stock_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce((select jsonb_build_object('as_of',observed_at,'rows',rows) from rocha_private.stock_snapshot where singleton=true),jsonb_build_object('as_of',null,'rows',null))
$$;
revoke all on function public.rocha_stock_snapshot(), public.rocha_import_stock(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_stock_snapshot() to rocha_sales_reader;
grant execute on function public.rocha_import_stock(jsonb) to rocha_sales_importer;
notify pgrst, 'reload schema';
commit;
