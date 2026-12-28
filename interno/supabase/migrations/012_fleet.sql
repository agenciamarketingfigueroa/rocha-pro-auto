-- Independent of the sales/stock snapshots. Only a fully reconciled edition is visible.
begin;
create table rocha_private.fleet_chunks (
  digest text primary key,
  raw_rows jsonb not null
);
create table rocha_private.fleet_city (
  chunk text not null references rocha_private.fleet_chunks(digest),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  model text not null check (length(model) between 1 and 180),
  uf text not null check (uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO','S/I')),
  state_name text not null check (length(state_name) between 1 and 120),
  city text not null check (length(city) between 1 and 180),
  quantity integer not null check (quantity >= 0),
  uf_control integer not null check (uf_control >= 0),
  primary key (chunk,model,uf,city),
  check (uf <> 'S/I' or city = 'SEM INFORMAÇÃO')
);
create table rocha_private.fleet_editions (
  version uuid primary key default gen_random_uuid(),
  reference_month text not null,
  observed_at timestamptz not null,
  imported_at timestamptz not null default clock_timestamp(),
  source text not null,
  general_rows jsonb not null,
  chunks text[] not null
);
create index fleet_latest_idx on rocha_private.fleet_editions(reference_month desc,observed_at desc);
alter table rocha_private.fleet_chunks enable row level security;
alter table rocha_private.fleet_city enable row level security;
alter table rocha_private.fleet_editions enable row level security;
revoke all on rocha_private.fleet_chunks,rocha_private.fleet_city,rocha_private.fleet_editions
  from public,anon,authenticated,service_role,rocha_sales_reader,rocha_sales_importer;

create function rocha_private.authorize_fleet_import() returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from rocha_private.sheet_sync_identity where user_id=auth.uid()) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
end $$;
revoke all on function rocha_private.authorize_fleet_import() from public,anon,authenticated,service_role;

-- The content digest covers exact source labels, numbers, repeated controls and ranks.
-- One small immutable chunk per request keeps Apps Script retries inexpensive.
create function public.rocha_stage_fleet_chunk(p_payload text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  chunk_id text;
  body jsonb;
  inserted_count integer;
begin
  perform rocha_private.authorize_fleet_import();
  if p_payload is null or octet_length(p_payload)>3000000 then raise exception 'FROTA_LOTE'; end if;
  chunk_id := encode(sha256(convert_to(p_payload,'UTF8')),'hex');
  body := p_payload::jsonb;
  if jsonb_typeof(body) is distinct from 'array' or jsonb_array_length(body) not between 1 and 2000 then
    raise exception 'FROTA_LOTE';
  end if;
  insert into rocha_private.fleet_chunks values(chunk_id,body) on conflict do nothing;
  get diagnostics inserted_count=row_count;
  if inserted_count=0 then
    return jsonb_build_object('chunk',chunk_id,'applied',0,'replayed',true);
  end if;
  if exists(select from jsonb_array_elements(body) r where jsonb_typeof(r) <> 'array'
    or jsonb_array_length(r) <> 10 or jsonb_typeof(r->0) <> 'string'
    or jsonb_typeof(r->2) <> 'string' or jsonb_typeof(r->3) <> 'string'
    or jsonb_typeof(r->4) <> 'number' or (r->>4) !~ '^[0-9]+$'
    or jsonb_typeof(r->7) <> 'number' or (r->>7) !~ '^[0-9]+$') then
    raise exception 'FROTA_LINHA';
  end if;
  insert into rocha_private.fleet_city(chunk,month,model,uf,state_name,city,quantity,uf_control)
    select chunk_id,r->>9,btrim(r->>0),r->>1,btrim(r->>2),upper(regexp_replace(btrim(r->>3),'[[:space:]]+',' ','g')),(r->>4)::int,(r->>7)::int
    from jsonb_array_elements(body) r;
  return jsonb_build_object('chunk',chunk_id,'applied',jsonb_array_length(body),'replayed',false);
end $$;

-- General rows are independent controls: national totals repeat in every UF,
-- and UF totals repeat in every city. Only municipal quantities are additive.
create function public.rocha_publish_fleet(p_general jsonb,p_chunks text[],p_observed_at timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  previous rocha_private.fleet_editions%rowtype;
  ref_month text;
  ref_source text;
  issued uuid;
  fact_count integer;
begin
  perform rocha_private.authorize_fleet_import();
  perform pg_advisory_xact_lock(723419,12);
  if jsonb_typeof(p_general) is distinct from 'array' or jsonb_array_length(p_general) not between 1 and 10000
    or coalesce(cardinality(p_chunks),0) not between 1 and 2000
    or p_observed_at is null or not isfinite(p_observed_at) or p_observed_at > clock_timestamp()+interval '5 minutes' then
    raise exception 'FROTA_MANIFESTO';
  end if;
  ref_month:=p_general->0->>8;
  ref_source:=p_general->0->>9;
  if ref_month is null or ref_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or ref_source is null
    or ref_source !~ '^https://(dados\.transportes\.gov\.br|www\.gov\.br)/[^[:space:]]+$' then
    raise exception 'FROTA_REFERENCIA';
  end if;
  select * into previous from rocha_private.fleet_editions where reference_month=ref_month order by observed_at desc limit 1;
  if previous.chunks=p_chunks and previous.general_rows=p_general then
    return jsonb_build_object('version',previous.version,'applied',0,'replayed',true);
  end if;
  if p_observed_at <= previous.observed_at then raise exception 'FROTA_OBSERVACAO_ANTIGA'; end if;
  if exists(select from jsonb_array_elements(p_general) r where jsonb_typeof(r)<>'array'
    or jsonb_array_length(r) not between 10 and 11 or jsonb_typeof(r->0)<>'string' or jsonb_typeof(r->2)<>'string'
    or coalesce(length(btrim(r->>0)),0) not between 1 and 180
    or coalesce(length(btrim(r->>2)),0) not between 1 and 120
    or jsonb_typeof(r->3) <> 'number' or (r->>3) !~ '^[0-9]+$'
    or jsonb_typeof(r->5) <> 'number' or (r->>5) !~ '^[0-9]+$'
    or r->>8 is distinct from ref_month or r->>9 is distinct from ref_source)
    or exists(select from jsonb_array_elements(p_general) r group by btrim(r->>0),r->>1 having count(*)>1)
    -- These tabs already contain model families. Ambiguous re-spellings must
    -- be resolved at source before they can become overlapping populations.
    or exists(select from jsonb_array_elements(p_general) r
      group by lower(regexp_replace(btrim(r->>0),'[[:space:]/-]+','','g'))
      having count(distinct btrim(r->>0))>1)
    or exists(select from jsonb_array_elements(p_general) r group by btrim(r->>0)
              having min((r->>5)::bigint)<>max((r->>5)::bigint) or sum((r->>3)::bigint)<>max((r->>5)::bigint)) then
    raise exception 'FROTA_CONTROLE_NACIONAL';
  end if;
  if (select count(*) from rocha_private.fleet_chunks where digest=any(p_chunks)) <> cardinality(p_chunks) then
    raise exception 'FROTA_PAGINAS';
  end if;
  if exists(select from rocha_private.fleet_city where chunk=any(p_chunks)
    group by model,uf,city having count(*)>1) then raise exception 'FROTA_MUNICIPIO_DUPLICADO'; end if;

  -- An omitted city, duplicate subtotal, changed month or inconsistent repeated UF
  -- control invalidates the entire edition. S/I participates in the check too.
  if exists(
    with controls as (
      select btrim(r->>0) model,r->>1 uf,btrim(r->>2) state_name,(r->>3)::bigint quantity
        from jsonb_array_elements(p_general) r
    ), facts as (
      select model,uf,min(state_name) state_name,max(state_name) last_state,min(month) first_month,max(month) last_month,
        sum(quantity) quantity,min(uf_control) min_control,max(uf_control) max_control
        from rocha_private.fleet_city where chunk=any(p_chunks) group by model,uf
    )
    select from controls c full join facts f using(model,uf)
    where c.model is null or (f.model is null and c.quantity<>0)
      or c.uf is null or c.uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO','S/I')
      or f.first_month<>ref_month or f.last_month<>ref_month or f.state_name<>c.state_name or f.last_state<>c.state_name
      or f.quantity<>c.quantity or f.min_control<>c.quantity or f.max_control<>c.quantity
  ) then raise exception 'FROTA_CONTROLE_UF'; end if;

  insert into rocha_private.fleet_editions(reference_month,observed_at,source,general_rows,chunks)
    values(ref_month,p_observed_at,ref_source,p_general,p_chunks) returning version into issued;
  select count(*) into fact_count from rocha_private.fleet_city where chunk=any(p_chunks);
  return jsonb_build_object('version',issued,'applied',fact_count,'replayed',false);
end $$;

create function public.rocha_fleet_snapshot(p_model text,p_uf text) returns jsonb
language sql stable security definer set search_path='' as $$
  with edition as materialized (
    select * from rocha_private.fleet_editions order by reference_month desc,observed_at desc limit 1
  ), controls as materialized (
    select btrim(r->>0) model,r->>1 uf,(r->>3)::bigint quantity
    from edition e cross join lateral jsonb_array_elements(e.general_rows) r
  ), vehicle as materialized (
    select * from controls where p_model is null or model=p_model
  ), zone as materialized (
    select * from vehicle where p_uf is null or uf=p_uf
  ), model_groups as (
    select model,sum(quantity)::bigint quantity from zone group by model
  ), state_groups as (
    select uf,sum(quantity)::bigint quantity from zone where uf<>'S/I' group by uf
  ), city_groups as materialized (
    select f.uf,f.city,sum(f.quantity)::bigint quantity
    from rocha_private.fleet_city f join edition e on f.chunk=any(e.chunks)
    where (p_model is null or f.model=p_model) and (p_uf is null or f.uf=p_uf)
      and f.uf<>'S/I' and f.city<>'SEM INFORMAÇÃO'
    group by f.uf,f.city having sum(f.quantity)>0
  ), top_cities as (
    select * from city_groups order by quantity desc,uf,city limit 15
  ), measures as (
    select (select sum(quantity) from zone) total,(select sum(quantity) from vehicle) national_total
  )
  select jsonb_build_object(
    'version',(select version from edition),'reference_month',(select reference_month from edition),
    'as_of',(select imported_at from edition),'source',(select source from edition),
    'available_models',coalesce((select jsonb_agg(model order by model) from (select distinct model from controls) m),'[]'),
    'available_ufs',coalesce((select jsonb_agg(uf order by uf) from (select distinct uf from vehicle where uf<>'S/I' and quantity>0) s),'[]'),
    'total',total,'national_total',national_total,
    'city_count',case when total is not null then (select count(*) from city_groups) end,
    'state_count',case when total is not null then (select count(*) from state_groups where quantity>0) end,
    'unknown_uf_quantity',case when total is not null then coalesce((select sum(quantity) from zone where uf='S/I'),0) end,
    'unknown_city_quantity',total-coalesce((select sum(quantity) from city_groups),0),
    'models',coalesce((select jsonb_agg(to_jsonb(m) order by quantity desc,model) from model_groups m),'[]'),
    'states',coalesce((select jsonb_agg(to_jsonb(s) order by quantity desc,uf) from state_groups s),'[]'),
    'cities',coalesce((select jsonb_agg(to_jsonb(c) order by quantity desc,uf,city) from top_cities c),'[]')
  ) from measures;
$$;
create function public.rocha_authenticated_fleet_snapshot(p_model text,p_uf text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform rocha_private.authorize_authenticated_reader();
  return public.rocha_fleet_snapshot(p_model,p_uf);
end $$;
revoke all on function public.rocha_stage_fleet_chunk(text),public.rocha_publish_fleet(jsonb,text[],timestamptz),
  public.rocha_fleet_snapshot(text,text),public.rocha_authenticated_fleet_snapshot(text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.rocha_stage_fleet_chunk(text),public.rocha_publish_fleet(jsonb,text[],timestamptz),
  public.rocha_authenticated_fleet_snapshot(text,text) to authenticated;
grant execute on function public.rocha_fleet_snapshot(text,text) to rocha_sales_reader;
notify pgrst,'reload schema';
commit;
