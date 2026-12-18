begin;
-- Null start requests the complete recorded operation. Explicit ranges retain
-- their 60-day bound. Existing reader / authenticated capability rules remain.
create or replace function public.rocha_sales_snapshot(p_start date,p_end date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_end is null or (p_start is not null and (p_end < p_start or p_end-p_start > 59)) then raise exception 'Invalid range'; end if;
  select jsonb_build_object('as_of',(select max(b.observed_at) from rocha_private.sales_batches b),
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
