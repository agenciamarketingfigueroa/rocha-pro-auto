-- Apply manually to a private Supabase project only after review.
-- No credentials, user identities or business records belong in this migration.
begin;
create schema if not exists rocha_private;
revoke all on schema rocha_private from public, anon, authenticated, service_role;

do $$ begin
  if not exists (select from pg_roles where rolname='rocha_sales_reader') then create role rocha_sales_reader nologin noinherit; end if;
  if not exists (select from pg_roles where rolname='rocha_sales_importer') then create role rocha_sales_importer nologin noinherit; end if;
end $$;
grant rocha_sales_reader, rocha_sales_importer to authenticator;
grant usage on schema public to rocha_sales_reader, rocha_sales_importer;

create table rocha_private.sales_batches (
  fingerprint text primary key,
  source text not null,
  observed_at timestamptz not null,
  row_count integer not null check (row_count between 1 and 5000),
  imported_at timestamptz not null default clock_timestamp()
);
create table rocha_private.sales (
  source text not null,
  order_id text not null check (length(order_id) between 1 and 300),
  line_id text not null check (length(line_id) between 1 and 300),
  sold_at timestamptz not null,
  sale_day date generated always as ((sold_at at time zone 'America/Sao_Paulo')::date) stored,
  sku text not null check (length(sku) between 1 and 300),
  product text not null check (length(product) between 1 and 300),
  quantity integer not null check (quantity between 1 and 999999),
  status text not null check (status in ('paid','cancelled','returned','refunded','pending')),
  gross numeric(14,2) check (gross >= 0),
  fee numeric(14,2) check (fee >= 0),
  seller_shipping numeric(14,2) check (seller_shipping >= 0),
  net numeric(14,2),
  observed_at timestamptz not null,
  imported_at timestamptz not null default clock_timestamp(),
  batch_fingerprint text not null references rocha_private.sales_batches(fingerprint),
  primary key (source, order_id, line_id),
  check (gross is null or fee is null or seller_shipping is null or net = gross - fee - seller_shipping)
);
create index sales_day_idx on rocha_private.sales(sale_day);
alter table rocha_private.sales enable row level security;
alter table rocha_private.sales_batches enable row level security;
-- No table grants or RLS policies for browser/authenticated/service roles.
revoke all on all tables in schema rocha_private from public, anon, authenticated, service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_import_sales(p_batch jsonb) returns jsonb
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
    if jsonb_typeof(r) <> 'object' or (select count(*) from jsonb_object_keys(r)) <> 11
      or not (r ?& array['sold_at_local','order_id','line_id','sku','product','quantity','status','gross','fee','seller_shipping','net']) then raise exception 'Invalid row'; end if;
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
      row(s.sold_at,s.sku,s.product,s.quantity,s.status,s.gross,s.fee,s.seller_shipping,s.net)
      is distinct from row((t->>'sold_at_local')::timestamp at time zone 'America/Sao_Paulo',t->>'sku',t->>'product',(t->>'quantity')::integer,t->>'status',(t->>'gross')::numeric,(t->>'fee')::numeric,(t->>'seller_shipping')::numeric,(t->>'net')::numeric)
  ) then raise exception 'Conflicting observation'; end if;
  insert into rocha_private.sales_batches(fingerprint,source,observed_at,row_count) values(v_fingerprint,source_name,observed,jsonb_array_length(p_batch->'rows'));
  insert into rocha_private.sales(source,order_id,line_id,sold_at,sku,product,quantity,status,gross,fee,seller_shipping,net,observed_at,batch_fingerprint)
    select source_name,t->>'order_id',t->>'line_id',(t->>'sold_at_local')::timestamp at time zone 'America/Sao_Paulo',t->>'sku',t->>'product',(t->>'quantity')::integer,t->>'status',(t->>'gross')::numeric,(t->>'fee')::numeric,(t->>'seller_shipping')::numeric,(t->>'net')::numeric,observed,v_fingerprint
    from jsonb_array_elements(p_batch->'rows') t
  on conflict (source,order_id,line_id) do update set
    sold_at=excluded.sold_at,sku=excluded.sku,product=excluded.product,quantity=excluded.quantity,status=excluded.status,
    gross=excluded.gross,fee=excluded.fee,seller_shipping=excluded.seller_shipping,net=excluded.net,
    observed_at=excluded.observed_at,imported_at=clock_timestamp(),batch_fingerprint=excluded.batch_fingerprint
  where excluded.observed_at > sales.observed_at;
  get diagnostics applied = row_count;
  return jsonb_build_object('applied',applied,'replayed',false);
end $$;

create function public.rocha_sales_snapshot(p_start date,p_end date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_start is null or p_end is null or p_end < p_start or p_end-p_start > 59 then raise exception 'Invalid range'; end if;
  -- One SQL snapshot; no paginated partial totals. Monetary JSON fields are text.
  select jsonb_build_object('as_of',(select max(b.observed_at) from rocha_private.sales_batches b),
    'rows',coalesce(jsonb_agg(jsonb_build_object('order_id',s.order_id,'line_id',s.line_id,'sale_day',s.sale_day,
      'sku',s.sku,'product',s.product,'quantity',s.quantity,'status',s.status,'gross',s.gross::text,
      'fee',s.fee::text,'seller_shipping',s.seller_shipping::text,'net',s.net::text) order by s.sale_day,s.order_id,s.line_id),'[]'::jsonb))
  into result from rocha_private.sales s where s.sale_day between p_start and p_end;
  return result;
end $$;
revoke all on function public.rocha_sales_snapshot(date,date), public.rocha_import_sales(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_sales_snapshot(date,date) to rocha_sales_reader;
grant execute on function public.rocha_import_sales(jsonb) to rocha_sales_importer;
notify pgrst, 'reload schema';
commit;
