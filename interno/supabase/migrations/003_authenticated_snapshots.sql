-- Apply after 001, only after review. This migration creates no access.
-- Provision user IDs and SHA-256 digests separately, outside Git and logs.
begin;

create table rocha_private.reader_authorizations (
  user_id uuid primary key,
  capability_sha256 text not null check (capability_sha256 ~ '^[0-9a-f]{64}$')
);
alter table rocha_private.reader_authorizations enable row level security;
revoke all on rocha_private.reader_authorizations from public, anon, authenticated, service_role, rocha_sales_reader, rocha_sales_importer;

-- A genuine Supabase Auth user token alone cannot read sales. The Worker must
-- additionally send an independent, high-entropy capability in this header.
-- Only the digest is stored in the database; never put a capability in SQL,
-- source control, browser code, access logs or a function argument.
create function rocha_private.authorize_authenticated_reader() returns void
language plpgsql security definer set search_path = '' as $$
declare
  headers jsonb;
  capability text;
begin
  headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  capability := headers->>'x-rocha-capability';
  if auth.uid() is null
    or capability is null
    or capability !~ '^[0-9a-f]{64}$'
    or not exists (
      select 1 from rocha_private.reader_authorizations a
      where a.user_id = auth.uid()
        and a.capability_sha256 = encode(sha256(convert_to(capability, 'UTF8')), 'hex')
    ) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end $$;
revoke all on function rocha_private.authorize_authenticated_reader() from public, anon, authenticated, service_role, rocha_sales_reader, rocha_sales_importer;

create function public.rocha_authenticated_sales_snapshot(p_start date, p_end date) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform rocha_private.authorize_authenticated_reader();
  return public.rocha_sales_snapshot(p_start, p_end);
end $$;

revoke all on function public.rocha_authenticated_sales_snapshot(date,date) from public, anon, authenticated, service_role;
grant execute on function public.rocha_authenticated_sales_snapshot(date,date) to authenticated;
notify pgrst, 'reload schema';
commit;
