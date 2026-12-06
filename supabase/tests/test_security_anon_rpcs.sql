-- Test for 20261206190000_security_close_anon_rpcs.sql.
-- Simulates Supabase's direct grants to anon/authenticated, applies the migration again and
-- checks that nobody can call the internal helpers through the API any more.
\set ON_ERROR_STOP 1
grant execute on function public.match_write_field(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.ifa_roster_propose_core(jsonb) to anon, authenticated;
grant execute on function public.propose_ifa_roster(jsonb) to anon, authenticated;
\ir ../migrations/20261206190000_security_close_anon_rpcs.sql
do $$
begin
  if has_function_privilege('anon', 'public.match_write_field(uuid,text,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.match_write_field(uuid,text,jsonb)', 'execute') then
    raise exception 'FAIL: match_write_field still callable';
  end if;
  if has_function_privilege('anon', 'public.ifa_roster_propose_core(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.ifa_roster_propose_core(jsonb)', 'execute') then
    raise exception 'FAIL: ifa_roster_propose_core still callable';
  end if;
  if has_function_privilege('anon', 'public.propose_ifa_roster(jsonb)', 'execute') then
    raise exception 'FAIL: propose_ifa_roster callable by anon';
  end if;
  if not has_function_privilege('authenticated', 'public.propose_ifa_roster(jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.set_match_override(uuid,text,jsonb)', 'execute') then
    raise exception 'FAIL: app functions lost their grant';
  end if;
end $$;

-- a signed-in user who is not a platform admin is refused
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000beef","role":"authenticated"}', false);
do $$
begin
  perform public.propose_ifa_roster('{}'::jsonb);
  raise exception 'FAIL: non-admin could propose a roster';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims', '', false);
\echo 'security anon rpcs: PASS'
