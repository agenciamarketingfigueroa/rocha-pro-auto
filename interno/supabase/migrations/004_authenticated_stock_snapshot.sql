-- Optional: apply only after both 002 and 003 have been applied and reviewed.
begin;
create function public.rocha_authenticated_stock_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform rocha_private.authorize_authenticated_reader();
  return public.rocha_stock_snapshot();
end $$;
revoke all on function public.rocha_authenticated_stock_snapshot() from public, anon, authenticated, service_role;
grant execute on function public.rocha_authenticated_stock_snapshot() to authenticated;
notify pgrst, 'reload schema';
commit;
