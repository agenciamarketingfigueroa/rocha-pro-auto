begin;
create table rocha_private.sheet_sync_identity (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table rocha_private.sheet_sync_identity enable row level security;
revoke all on rocha_private.sheet_sync_identity from public, anon, authenticated,
  service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_sheet_sync(p_tab text, p_batch jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from rocha_private.sheet_sync_identity where user_id=auth.uid()) then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if p_tab='Estoque' then return public.rocha_import_sheet_stock(p_batch); end if;
  if p_tab='Pedidos' and p_batch->>'source'='spreadsheet' then
    return public.rocha_import_sales(p_batch);
  end if;
  raise exception 'Invalid import source';
end $$;
revoke all on function public.rocha_sheet_sync(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.rocha_sheet_sync(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
