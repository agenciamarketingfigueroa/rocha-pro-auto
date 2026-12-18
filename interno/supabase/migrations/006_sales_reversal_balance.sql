-- Confirmed source meaning: reversed rows keep original gross and the actual
-- post-refund balance in net. They remain excluded from sales KPIs and rankings.
begin;
do $$
declare arithmetic_constraint text;
begin
  select c.conname into strict arithmetic_constraint
  from pg_constraint c
  where c.conrelid = 'rocha_private.sales'::regclass and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%net =%gross%fee%seller_shipping%';
  execute format('alter table rocha_private.sales drop constraint %I', arithmetic_constraint);
end $$;
alter table rocha_private.sales add constraint sales_net_by_status_check check (
  status in ('cancelled','returned','refunded')
  or gross is null or fee is null or seller_shipping is null
  or net = gross - fee - seller_shipping
);
commit;
