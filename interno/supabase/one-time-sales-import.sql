-- Optional, temporary bridge for a single reviewed batch; do not apply automatically.
-- Register only SHA-256 hashes and a verified Auth UUID as administrator. Never
-- store the capability or batch itself in SQL editor history or in this table.
begin;
create table rocha_private.one_time_sales_imports (
  capability_hash text primary key check (capability_hash ~ '^[0-9a-f]{64}$'),
  batch_hash text not null check (batch_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null,
  expires_at timestamptz not null
);
alter table rocha_private.one_time_sales_imports enable row level security;
revoke all on rocha_private.one_time_sales_imports from public, anon, authenticated, service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_import_sales_once(p_capability text, p_batch_text text)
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
  v_result := public.rocha_import_sales(p_batch_text::jsonb);
  delete from rocha_private.one_time_sales_imports where capability_hash=v_hash;
  return v_result;
end $$;
revoke all on function public.rocha_import_sales_once(text,text) from public, anon, authenticated, service_role;
grant execute on function public.rocha_import_sales_once(text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
