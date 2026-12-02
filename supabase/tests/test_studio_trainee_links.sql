-- Tests for 20261202120000_studio_trainee_links.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
$$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if position(p_msg in sqlerrm) = 0 then raise exception 'expected "%" got "%"', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" for: %', p_msg, p_sql;
end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text) to authenticated;

insert into auth.users (id, email) values
  ('f3000000-0000-4000-8000-0000000000c1', 'tl-coach@test.invalid'),
  ('f3000000-0000-4000-8000-0000000000a1', 'tl-parent@test.invalid'),
  ('f3000000-0000-4000-8000-0000000000d1', 'tl-kid@test.invalid'),
  ('f3000000-0000-4000-8000-0000000000a2', 'tl-other@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f3000000-0000-4000-8000-0000000000b1', 'f3000000-0000-4000-8000-0000000000c1', 'דני');

set local role authenticated;
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000c1');
select set_config('t.p', studio_add_trainee('f3000000-0000-4000-8000-0000000000b1', 'נועם', 'לוי', 2013)::text, true);
select pg_temp.check(studio_trainee_family('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid) = '{"parent": false, "self": false}'::jsonb, 'nobody yet');
select set_config('t.kid', studio_trainee_link('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 'self')::text, true);
select set_config('t.par', studio_trainee_link('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 'parent')::text, true);
select pg_temp.expect_error($$select studio_trainee_link('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 'coach')$$, 'bad relation');

-- the kid claims their own card
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000d1');
select pg_temp.check(studio_invite_trainee(current_setting('t.kid')::uuid)->>'relation' = 'self', 'kid link');
select pg_temp.check(studio_claim_trainee(current_setting('t.kid')::uuid, false) = current_setting('t.p')::uuid, 'kid claimed (relation from link)');
select pg_temp.check((select relation from player_guardians where user_id = 'f3000000-0000-4000-8000-0000000000d1') = 'self', 'kid is self');
-- the parent link still works after the kid joined
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_invite_trainee(current_setting('t.par')::uuid) is not null, 'parent link open');
select studio_claim_trainee(current_setting('t.par')::uuid, true);
select pg_temp.check((select relation from player_guardians where user_id = 'f3000000-0000-4000-8000-0000000000a1') = 'parent', 'parent is parent even if p_self');
select pg_temp.check((select count(*) from studio_children()) = 1, 'parent sees child');
-- used links are closed
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_invite_trainee(current_setting('t.kid')::uuid) is null, 'kid link used');
select pg_temp.expect_error($$select studio_claim_trainee(current_setting('t.par')::uuid, false)$$, 'invalid invite');
-- no new links for roles that are taken
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_family('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid) = '{"parent": true, "self": true}'::jsonb, 'both joined');
select pg_temp.expect_error($$select studio_trainee_link('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 'self')$$, 'already joined');
-- another coach can't ask
select pg_temp.as_user('f3000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_trainee_family('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid) is null, 'stranger gets nothing');
select pg_temp.expect_error($$select studio_trainee_link('f3000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 'parent')$$, 'not authorized');
rollback;
