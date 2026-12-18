-- Optional: preserve old rows, add only destination UF. Apply once after 001/003.
begin;
alter table rocha_private.sales add column destination_state text check (destination_state is null or destination_state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'));

create or replace function public.rocha_import_sales(p_batch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_fingerprint text;
  source_name text;
  observed timestamptz;
  r jsonb;
  field text;
  applied integer;
begin
  if jsonb_typeof(p_batch) <> 'object' or p_batch->>'version' is distinct from '1'
    or (select count(*) from jsonb_object_keys(p_batch)) <> 4
    or not (p_batch ?& array['version','source','observed_at','rows'])
    or coalesce(p_batch->>'source','') !~ '^[a-z][a-z0-9_-]{0,39}$'
    or coalesce(p_batch->>'observed_at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
    or jsonb_typeof(p_batch->'rows') <> 'array' then raise exception 'Invalid batch'; end if;
  if jsonb_array_length(p_batch->'rows') not between 1 and 5000 then raise exception 'Invalid batch size'; end if;
  source_name := p_batch->>'source';
  observed := (p_batch->>'observed_at')::timestamptz;
  if observed > clock_timestamp() + interval '5 minutes' then raise exception 'Future observation'; end if;
  -- Serializes concurrent imports, so stale snapshots cannot revive a return.
  perform pg_advisory_xact_lock(723419,1);
  v_fingerprint := encode(sha256(convert_to(p_batch::text,'UTF8')),'hex');
  if exists(select 1 from rocha_private.sales_batches b where b.fingerprint=v_fingerprint) then
    return jsonb_build_object('applied',0,'replayed',true);
  end if;
  for r in select value from jsonb_array_elements(p_batch->'rows') loop
    if jsonb_typeof(r) <> 'object' or (select count(*) from jsonb_object_keys(r)) not in (11,12)
      or not (r ?& array['sold_at_local','order_id','line_id','sku','product','quantity','status','gross','fee','seller_shipping','net'])
      or ((select count(*) from jsonb_object_keys(r))=12 and not (r ? 'destination_state')) then raise exception 'Invalid row'; end if;
    if r ? 'destination_state' and r->'destination_state' <> 'null'::jsonb and
      (jsonb_typeof(r->'destination_state') <> 'string' or r->>'destination_state' not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')) then raise exception 'Invalid destination state'; end if;
    foreach field in array array['order_id','line_id','sku','product'] loop
      if jsonb_typeof(r->field) <> 'string' or length(btrim(r->>field)) not between 1 and 300
        or (r->>field) ~ '[[:cntrl:]]' then raise exception 'Invalid text'; end if;
    end loop;
    if (r->>'order_id') ~ '^[+-]?\d+([.,]\d+)?[eE][+-]?\d+$' or (r->>'order_id') ~ '^\d+[.,]\d+$'
      or coalesce(r->>'sold_at_local','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$'
      or jsonb_typeof(r->'sold_at_local') <> 'string'
      or jsonb_typeof(r->'quantity') <> 'number' or (r->>'quantity') !~ '^[1-9]\d{0,5}$'
      or coalesce(r->>'status','') not in ('paid','cancelled','returned','refunded','pending') then raise exception 'Invalid sale'; end if;
    if to_char((r->>'sold_at_local')::timestamp,'YYYY-MM-DD"T"HH24:MI:SS') <> r->>'sold_at_local' then raise exception 'Invalid local date'; end if;
    -- Reject subcent values before any numeric(14,2) cast can round them.
    foreach field in array array['gross','fee','seller_shipping','net'] loop
      if r->field <> 'null'::jsonb and (jsonb_typeof(r->field) <> 'string' or (r->>field) !~ '^-?\d{1,12}\.\d{2}$') then raise exception 'Invalid money'; end if;
    end loop;
  end loop;
  if exists(select 1 from jsonb_array_elements(p_batch->'rows') t group by t->>'order_id',t->>'line_id' having count(*)>1) then raise exception 'Duplicate line'; end if;
  -- Same observation with conflicting contents must be reconciled, never last-write-wins.
  if exists (
    select 1 from jsonb_array_elements(p_batch->'rows') t join rocha_private.sales s
      on s.source=source_name and s.order_id=t->>'order_id' and s.line_id=t->>'line_id'
    where s.observed_at=observed and
      (row(s.sold_at,s.sku,s.product,s.quantity,s.status,s.gross,s.fee,s.seller_shipping,s.net)
      is distinct from row((t->>'sold_at_local')::timestamp at time zone 'America/Sao_Paulo',t->>'sku',t->>'product',(t->>'quantity')::integer,t->>'status',(t->>'gross')::numeric,(t->>'fee')::numeric,(t->>'seller_shipping')::numeric,(t->>'net')::numeric)
      or (t ? 'destination_state' and s.destination_state is distinct from t->>'destination_state'))
  ) then raise exception 'Conflicting observation'; end if;
  insert into rocha_private.sales_batches(fingerprint,source,observed_at,row_count) values(v_fingerprint,source_name,observed,jsonb_array_length(p_batch->'rows'));
  insert into rocha_private.sales(source,order_id,line_id,sold_at,sku,product,quantity,status,gross,fee,seller_shipping,net,destination_state,observed_at,batch_fingerprint)
    select source_name,t->>'order_id',t->>'line_id',(t->>'sold_at_local')::timestamp at time zone 'America/Sao_Paulo',t->>'sku',t->>'product',(t->>'quantity')::integer,t->>'status',(t->>'gross')::numeric,(t->>'fee')::numeric,(t->>'seller_shipping')::numeric,(t->>'net')::numeric,t->>'destination_state',observed,v_fingerprint
    from jsonb_array_elements(p_batch->'rows') t
  on conflict (source,order_id,line_id) do update set
    sold_at=excluded.sold_at,sku=excluded.sku,product=excluded.product,quantity=excluded.quantity,status=excluded.status,
    gross=excluded.gross,fee=excluded.fee,seller_shipping=excluded.seller_shipping,net=excluded.net,
    destination_state=case when (select t ? 'destination_state' from jsonb_array_elements(p_batch->'rows') t where t->>'order_id'=excluded.order_id and t->>'line_id'=excluded.line_id) then excluded.destination_state else sales.destination_state end,
    observed_at=excluded.observed_at,imported_at=clock_timestamp(),batch_fingerprint=excluded.batch_fingerprint
  where excluded.observed_at > sales.observed_at;
  get diagnostics applied = row_count;
  return jsonb_build_object('applied',applied,'replayed',false);
end $$;

create or replace function public.rocha_sales_snapshot(p_start date,p_end date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_start is null or p_end is null or p_end < p_start or p_end-p_start > 59 then raise exception 'Invalid range'; end if;
  -- One SQL snapshot; no paginated partial totals. Monetary JSON fields are text.
  select jsonb_build_object('as_of',(select max(b.observed_at) from rocha_private.sales_batches b),
    'rows',coalesce(jsonb_agg(jsonb_build_object('order_id',s.order_id,'line_id',s.line_id,'sale_day',s.sale_day,
      'sku',s.sku,'product',s.product,'quantity',s.quantity,'status',s.status,'gross',s.gross::text,
      'fee',s.fee::text,'seller_shipping',s.seller_shipping::text,'net',s.net::text,'destination_state',s.destination_state) order by s.sale_day,s.order_id,s.line_id),'[]'::jsonb))
  into result from rocha_private.sales s where s.sale_day between p_start and p_end;
  return result;
end $$;
revoke all on function public.rocha_sales_snapshot(date,date), public.rocha_import_sales(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_sales_snapshot(date,date) to rocha_sales_reader;
grant execute on function public.rocha_import_sales(jsonb) to rocha_sales_importer;
notify pgrst, 'reload schema';
commit;
