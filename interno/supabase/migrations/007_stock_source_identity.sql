-- Apply after 002 and the existing one-time import bridge.
-- MLBU identifies a user product; preserve it separately from numeric variations.
-- The reviewed, exact-batch authorization is reused for stock without new roles.
begin;
create or replace function public.rocha_import_stock(p_batch jsonb) returns jsonb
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
    if jsonb_typeof(r)<>'object' or (select count(*) from jsonb_object_keys(r)) not in (7,8)
      or ((select count(*) from jsonb_object_keys(r))=8 and not (r ? 'user_product_id'))
      or not (r ?& array['listing_id','variation_id','sku','product','quantity','status','components'])
      or jsonb_typeof(r->'listing_id')<>'string' or coalesce(r->>'listing_id','') !~ '^MLB[0-9]+$'
      or (r->'variation_id'<>'null'::jsonb and (jsonb_typeof(r->'variation_id')<>'string' or coalesce(r->>'variation_id','') !~ '^[0-9]{1,40}$'))
      or jsonb_typeof(r->'sku')<>'string' or length(btrim(r->>'sku')) not between 1 and 120
      or jsonb_typeof(r->'product')<>'string' or length(btrim(r->>'product')) not between 1 and 300
      or (r->'quantity'<>'null'::jsonb and (jsonb_typeof(r->'quantity')<>'number' or coalesce(r->>'quantity','') !~ '^(0|[1-9][0-9]{0,8})$'))
      or coalesce(r->>'status','') not in ('active','paused','closed','unknown')
      or (r->'components'<>'null'::jsonb and jsonb_typeof(r->'components')<>'array') then raise exception 'Invalid stock row'; end if;
    if r ? 'user_product_id' and r->'user_product_id' <> 'null'::jsonb and
      (jsonb_typeof(r->'user_product_id') <> 'string' or r->>'user_product_id' !~ '^MLBU[0-9]{1,10}$') then raise exception 'Invalid user product'; end if;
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

create or replace function public.rocha_import_sales_once(p_capability text, p_batch_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text;
  v_result jsonb;
begin
  if auth.uid() is null or p_capability is null or p_capability !~ '^[0-9a-f]{64}$'
     or p_batch_text is null or octet_length(p_batch_text) > 10000000 then
    raise exception 'Import not authorized';
  end if;
  v_hash := encode(sha256(convert_to(p_capability, 'UTF8')), 'hex');
  -- Lock ensures two simultaneous requests cannot both use the authorization.
  perform 1 from rocha_private.one_time_sales_imports c
    where c.capability_hash=v_hash and c.user_id=auth.uid()
      and c.expires_at > clock_timestamp()
      and c.batch_hash=encode(sha256(convert_to(p_batch_text, 'UTF8')), 'hex')
    for update;
  if not found then raise exception 'Import not authorized'; end if;
  -- Existing validator and upsert enforce atomicity, idempotence and exact cents.
  if (p_batch_text::jsonb)->>'source' = 'mercado_livre' then
    v_result := public.rocha_import_stock(p_batch_text::jsonb);
  else
    v_result := public.rocha_import_sales(p_batch_text::jsonb);
  end if;
  delete from rocha_private.one_time_sales_imports where capability_hash=v_hash;
  return v_result;
end $$;
revoke all on function public.rocha_import_sales_once(text,text) from public, anon, authenticated, service_role;
grant execute on function public.rocha_import_sales_once(text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
