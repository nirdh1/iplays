-- Tests for 20261203150000_studio_training_plans.sql (run by supabase/tests/run_all.sh).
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
-- c1 private coach (business b1), c2 another private coach (b2), a1 parent of p1 (trainee of b1),
-- a2 parent of p2 (not a trainee), e1 a user with nothing
insert into auth.users (id, email) values
  ('fb000000-0000-4000-8000-0000000000c1', 'tp-coach@test.invalid'),
  ('fb000000-0000-4000-8000-0000000000c2', 'tp-coach2@test.invalid'),
  ('fb000000-0000-4000-8000-0000000000a1', 'tp-parent@test.invalid'),
  ('fb000000-0000-4000-8000-0000000000a2', 'tp-parent2@test.invalid'),
  ('fb000000-0000-4000-8000-0000000000e1', 'tp-nobody@test.invalid');
insert into players (id, first_name, last_name, birth_year) values
  ('fb000000-0000-4000-8000-000000000001', 'נועם', 'ל', 2013),
  ('fb000000-0000-4000-8000-000000000002', 'יעל', 'כ', 2013);
insert into player_guardians (player_id, user_id, relation) values
  ('fb000000-0000-4000-8000-000000000001', 'fb000000-0000-4000-8000-0000000000a1', 'parent'),
  ('fb000000-0000-4000-8000-000000000002', 'fb000000-0000-4000-8000-0000000000a2', 'parent');
insert into coaching_businesses (id, owner_id, name) values
  ('fb000000-0000-4000-8000-0000000000b1', 'fb000000-0000-4000-8000-0000000000c1', 'דני'),
  ('fb000000-0000-4000-8000-0000000000b2', 'fb000000-0000-4000-8000-0000000000c2', 'רוני');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fb000000-0000-4000-8000-0000000000b1', 'fb000000-0000-4000-8000-000000000001', 'fb000000-0000-4000-8000-0000000000c1');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('fb000000-0000-4000-8000-0000000000d1', 'fb000000-0000-4000-8000-0000000000b1', 'אימון', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 6),
  ('fb000000-0000-4000-8000-0000000000d2', 'fb000000-0000-4000-8000-0000000000b2', 'אחר', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 6);
select set_config('tp.base', (select id::text from exercises where scope = 'iplays' and status <> 'archived' order by title limit 1), true);
select set_config('tp.base2', (select id::text from exercises where scope = 'iplays' and status <> 'archived' order by title offset 1 limit 1), true);

set local role authenticated;
-- the private coach reads the base library and writes a personal exercise
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from exercises where scope = 'iplays') > 0, 'coach reads the base library');
select set_config('tp.mine', save_exercise(null, 'personal', null, jsonb_build_object('title', 'כדרור בין קונוסים', 'category', 'technique'))::text, true);
select pg_temp.check((select count(*) from exercises where id = current_setting('tp.mine')::uuid) = 1, 'own exercise visible');
select pg_temp.check(copy_exercise(current_setting('tp.base')::uuid, 'personal') is not null, 'copy from the base library');
select pg_temp.expect_error($$select save_exercise(current_setting('tp.base')::uuid, 'personal', null, '{"title":"x y"}'::jsonb)$$, 'not allowed');

-- a plan: exercise from the library, own exercise, stations, a break
select set_config('tp.plan', studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b1', jsonb_build_object(
  'title', 'מסירות ושליטה', 'goal', 'מסירה ראשונה', 'notes', '', 'blocks', jsonb_build_array(
    jsonb_build_object('kind', 'exercise', 'exercise_id', current_setting('tp.base'), 'duration_min', 15),
    jsonb_build_object('kind', 'break', 'title', 'שתייה', 'duration_min', 3),
    jsonb_build_object('kind', 'stations', 'groups', 3, 'rounds', 3, 'station_min', 8, 'transition_min', 1, 'stations', jsonb_build_array(
      jsonb_build_object('exercise_id', current_setting('tp.mine')), jsonb_build_object('exercise_id', current_setting('tp.base2')),
      jsonb_build_object('title', 'בעיטות לשער', 'responsible', 'עוזר'))))))::text, true);
select pg_temp.check((studio_plan(current_setting('tp.plan')::uuid) ->> 'total_min')::int = 15 + 3 + (3 * 8 + 2 * 1), 'total minutes, stations counted once');
select pg_temp.check(studio_plan(current_setting('tp.plan')::uuid) -> 'blocks' -> 0 -> 'exercise' ->> 'id' = current_setting('tp.base'), 'exercise details');
select pg_temp.check(studio_plan(current_setting('tp.plan')::uuid) -> 'blocks' -> 2 -> 'stations' -> 0 -> 'exercise' ->> 'title' = 'כדרור בין קונוסים', 'station exercise');
select pg_temp.check(jsonb_array_length(studio_plans('fb000000-0000-4000-8000-0000000000b1')) = 1, 'plan list');
-- bad plans are refused
select pg_temp.expect_error($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b1', '{"title":"x","blocks":[]}'::jsonb)$$, 'check');
select pg_temp.expect_error($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b1', '{"title":"תוכנית","blocks":[{"kind":"exercise","duration_min":10}]}'::jsonb)$$, 'needs an exercise');
select pg_temp.expect_error($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b1', '{"title":"תוכנית","blocks":[{"kind":"stations","rounds":3,"stations":[{"title":"א"},{"title":"ב"}]}]}'::jsonb)$$, 'more rounds');
select pg_temp.expect_error($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b1', '{"title":"תוכנית","blocks":[{"kind":"exercise","title":"א","duration_min":500}]}'::jsonb)$$, 'bad plan');
select pg_temp.expect_error($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b2', '{"title":"תוכנית","blocks":[]}'::jsonb)$$, 'not authorized');

-- assign to a session; the snapshot does not change when the plan changes
select studio_assign_plan('fb000000-0000-4000-8000-0000000000d1', current_setting('tp.plan')::uuid);
select studio_save_plan(current_setting('tp.plan')::uuid, null, jsonb_build_object('title', 'שם חדש', 'blocks', '[]'::jsonb));
select pg_temp.check(studio_session_plans('fb000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days') -> 0 -> 'snapshot' ->> 'title' = 'מסירות ושליטה', 'snapshot frozen');
select pg_temp.expect_error($$select studio_assign_plan('fb000000-0000-4000-8000-0000000000d2', current_setting('tp.plan')::uuid)$$, 'not authorized');

-- the other coach sees nothing and cannot touch it, nor the personal exercise
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000c2');
select pg_temp.check(studio_plan(current_setting('tp.plan')::uuid) is null, 'other coach: no plan');
select pg_temp.check(studio_plans('fb000000-0000-4000-8000-0000000000b1') = '[]'::jsonb, 'other coach: no list');
select pg_temp.check(studio_session_plans('fb000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days') = '[]'::jsonb, 'other coach: no sessions');
select pg_temp.check((select count(*) from exercises where id = current_setting('tp.mine')::uuid) = 0, 'other coach: personal exercise hidden');
select pg_temp.expect_error($$select studio_save_plan(current_setting('tp.plan')::uuid, null, '{"title":"גניבה","blocks":[]}'::jsonb)$$, 'not authorized');
select pg_temp.expect_error($$select studio_archive_plan(current_setting('tp.plan')::uuid)$$, 'not authorized');
select pg_temp.expect_error($$select studio_unassign_plan('fb000000-0000-4000-8000-0000000000d1')$$, 'not authorized');
-- the other coach cannot put my personal exercise in a plan
select pg_temp.expect_error(format($$select studio_save_plan(null, 'fb000000-0000-4000-8000-0000000000b2', '{"title":"תוכנית","blocks":[{"kind":"exercise","exercise_id":"%s"}]}'::jsonb)$$, current_setting('tp.mine')), 'exercise not found');

-- families: the trainee's parent sees title and goal only; others nothing
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_family_plan_summaries() = jsonb_build_array(jsonb_build_object('session_id', 'fb000000-0000-4000-8000-0000000000d1', 'title', 'מסירות ושליטה', 'goal', 'מסירה ראשונה')), 'parent: title and goal');
select pg_temp.check(studio_plan(current_setting('tp.plan')::uuid) is null, 'parent: no full plan');
select pg_temp.check((select count(*) from exercises) = 0, 'parent: no library');
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_family_plan_summaries() = '[]'::jsonb, 'other parent: nothing');
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000e1');
select pg_temp.check((select count(*) from exercises) = 0, 'nobody: no library');
select pg_temp.expect_error($$select save_exercise(null, 'personal', null, '{"title":"א ב","category":"technique"}'::jsonb)$$, 'not allowed');

-- archive keeps the session's snapshot; unassign removes it
select pg_temp.as_user('fb000000-0000-4000-8000-0000000000c1');
select studio_archive_plan(current_setting('tp.plan')::uuid);
select pg_temp.check(studio_plans('fb000000-0000-4000-8000-0000000000b1') = '[]'::jsonb, 'archived plan hidden');
select pg_temp.check(jsonb_array_length(studio_session_plans('fb000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days')) = 1, 'session keeps the snapshot');
select studio_unassign_plan('fb000000-0000-4000-8000-0000000000d1');
select pg_temp.check(studio_session_plans('fb000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days') = '[]'::jsonb, 'unassigned');
-- no direct access to the tables
select pg_temp.expect_error($$select * from coaching_plans$$, 'permission denied');
select pg_temp.expect_error($$insert into coaching_plan_assignments (session_id, business_id, snapshot) values (gen_random_uuid(), 'fb000000-0000-4000-8000-0000000000b1', '{}')$$, 'permission denied');
rollback;
