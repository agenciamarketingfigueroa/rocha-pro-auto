begin;

create table rocha_private.dispatch_deadlines (
  reference_day date primary key,
  cutoff time(0) not null check (cutoff < time '24:00' and extract(second from cutoff)=0),
  observed_at timestamptz not null
);
alter table rocha_private.dispatch_deadlines enable row level security;
revoke all on rocha_private.dispatch_deadlines from public, anon, authenticated,
  service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_import_dispatch_deadlines(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
  if not exists(select 1 from rocha_private.sheet_sync_identity where user_id=auth.uid()) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Invalid dispatch rows'; end if;
  if exists(select 1 from jsonb_to_recordset(p_rows) r(day text, cutoff text, observed_at text)
      where r.day is null or r.day !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         or r.cutoff is null or r.cutoff !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or r.observed_at is null or r.observed_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]+)?Z$') then
    raise exception 'Invalid dispatch observation';
  end if;
  insert into rocha_private.dispatch_deadlines as d(reference_day,cutoff,observed_at)
    select day,cutoff,observed_at from jsonb_to_recordset(p_rows) r(day date,cutoff time,observed_at timestamptz)
    order by day
    on conflict(reference_day) do update set cutoff=excluded.cutoff, observed_at=excluded.observed_at
      where excluded.observed_at>d.observed_at;
  get diagnostics changed=row_count;
  return jsonb_build_object('applied',changed,'replayed',changed=0);
end $$;
revoke all on function public.rocha_import_dispatch_deadlines(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_import_dispatch_deadlines(jsonb) to authenticated;

-- Extend the existing protected snapshot, including when the sales period is empty.
create or replace function public.rocha_sales_snapshot(p_start date,p_end date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_end is null or (p_start is not null and (p_end < p_start or p_end-p_start > 59)) then raise exception 'Invalid range'; end if;
  select jsonb_build_object('as_of',(select max(b.observed_at) from rocha_private.sales_batches b),
    'dispatch',(select jsonb_build_object('day',d.reference_day,'time',to_char(d.cutoff,'HH24:MI'),'observed_at',d.observed_at)
      from rocha_private.dispatch_deadlines d where d.reference_day=p_end),
    'operation_start',min(s.sale_day),
    'rows',coalesce(jsonb_agg(jsonb_build_object('order_id',s.order_id,'line_id',s.line_id,'sale_day',s.sale_day,
      'sku',s.sku,'product',s.product,'quantity',s.quantity,'status',s.status,'gross',s.gross::text,
      'fee',s.fee::text,'seller_shipping',s.seller_shipping::text,'net',s.net::text,'destination_state',s.destination_state) order by s.sale_day,s.order_id,s.line_id),'[]'::jsonb))
  into result from rocha_private.sales s where s.sale_day <= p_end and (p_start is null or s.sale_day >= p_start);
  return result;
end $$;
revoke all on function public.rocha_sales_snapshot(date,date) from public, anon, authenticated, service_role;
grant execute on function public.rocha_sales_snapshot(date,date) to rocha_sales_reader;
notify pgrst, 'reload schema';
commit;
