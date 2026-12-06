-- Rollback of 20261206190000_security_close_anon_rpcs.sql: restores the earlier check and
-- grants (this REOPENS the two holes; use only if the fix breaks something).
begin;
create or replace function public.propose_ifa_roster(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not is_platform_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return ifa_roster_propose_core(p);
end;
$$;
grant execute on function public.match_write_field(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.ifa_roster_propose_core(jsonb) to anon, authenticated;
grant execute on function public.propose_ifa_roster(jsonb) to anon, authenticated;
commit;
