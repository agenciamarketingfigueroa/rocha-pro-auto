-- Read-only audit used after applying 001_private_sales.sql.
-- Results contain schema/security metadata only, never order records.
select 'private_tables_and_rls' as check_name,
       (count(*) = 2 and bool_and(c.relrowsecurity)) as passed
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='rocha_private' and c.relname in ('sales','sales_batches')
union all
select 'no_direct_table_access', bool_and(
  not has_table_privilege(r,'rocha_private.sales','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege(r,'rocha_private.sales_batches','SELECT,INSERT,UPDATE,DELETE'))
from unnest(array['anon','authenticated','service_role','rocha_sales_reader','rocha_sales_importer']) r
union all
select 'reader_rpc_only',
  has_function_privilege('rocha_sales_reader','public.rocha_sales_snapshot(date,date)','EXECUTE')
  and not has_function_privilege('rocha_sales_reader','public.rocha_import_sales(jsonb)','EXECUTE')
union all
select 'importer_rpc_only',
  has_function_privilege('rocha_sales_importer','public.rocha_import_sales(jsonb)','EXECUTE')
  and not has_function_privilege('rocha_sales_importer','public.rocha_sales_snapshot(date,date)','EXECUTE')
union all
select 'no_public_rpc_execution', bool_and(
  not has_function_privilege(r,'public.rocha_sales_snapshot(date,date)','EXECUTE')
  and not has_function_privilege(r,'public.rocha_import_sales(jsonb)','EXECUTE'))
from unnest(array['anon','authenticated','service_role']) r
union all
select 'no_sales_imported', not exists(select 1 from rocha_private.sales)
  and not exists(select 1 from rocha_private.sales_batches);
