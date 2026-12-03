-- Tests for 20261203220000_studio_invite_preview.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
grant execute on function pg_temp.check(boolean, text) to anon, authenticated;
insert into auth.users (id, email) values
  ('fd000000-0000-4000-8000-0000000000c0', 'ip-coach@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a1', 'ip-parent@test.invalid');
insert into coaching_businesses (id, owner_id, name, sport) values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000c0', 'אימוני בדיקה', 'tennis');
insert into players (id, first_name, last_name, birth_year) values ('fd000000-0000-4000-8000-000000000001', 'סודי', 'מאוד', 2015);
insert into coaching_player_links (business_id, player_id, approved_by) values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-0000000000c0');
insert into coaching_invites (token, business_id, expires_at, max_uses, uses, revoked_at, player_id, relation) values
  ('fd000000-0000-4000-8000-00000000f001', 'fd000000-0000-4000-8000-0000000000b1', now() + interval '1 day', null, 0, null, null, null),
  ('fd000000-0000-4000-8000-00000000f002', 'fd000000-0000-4000-8000-0000000000b1', now() - interval '1 day', null, 0, null, null, null),
  ('fd000000-0000-4000-8000-00000000f003', 'fd000000-0000-4000-8000-0000000000b1', now() + interval '1 day', 1, 1, null, null, null),
  ('fd000000-0000-4000-8000-00000000f004', 'fd000000-0000-4000-8000-0000000000b1', now() + interval '1 day', null, 0, now(), null, null),
  ('fd000000-0000-4000-8000-00000000f005', 'fd000000-0000-4000-8000-0000000000b1', now() + interval '1 day', 1, 0, null, 'fd000000-0000-4000-8000-000000000001', 'parent');

-- a visitor with no account
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f001') @> '{"coach":"אימוני בדיקה","sport":"tennis","state":"ok","personal":false}', 'open link ok');
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f002')->>'state' = 'expired', 'expired');
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f003')->>'state' = 'used', 'used up');
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f004')->>'state' = 'revoked', 'revoked');
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f005') @> '{"state":"ok","personal":true,"relation":"parent"}', 'personal link');
-- nothing about the child before sign-in
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f005')::text not like '%סודי%'
  and studio_invite_preview('fd000000-0000-4000-8000-00000000f005')::text not like '%2015%', 'no child details for anon');
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-0000000000ff') is null, 'unknown token');
reset role;
select pg_temp.check(not has_function_privilege('anon', 'public.studio_invite_trainee(uuid)', 'execute'), 'trainee details still need sign-in');

-- once the parent took the child over, the personal link reads as used
insert into player_guardians (player_id, user_id, relation) values ('fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-0000000000a1', 'parent');
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fd000000-0000-4000-8000-0000000000a1', true);
select pg_temp.check(studio_invite_preview('fd000000-0000-4000-8000-00000000f005')->>'state' = 'used', 'claimed personal link');
reset role;
rollback;
