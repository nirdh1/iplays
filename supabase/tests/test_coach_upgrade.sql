-- Tests for the coach upgrade migrations (run by supabase/tests/run_all.sh):
--   20261208100000_coach_groups_manage, 20261208110000_coach_cards_overview,
--   20261208120000_coach_library_sports, 20261208130000_coach_library_seed,
--   20261208140000_coach_builder_programs.
-- Every check runs as a real role (authenticated with a JWT subject, or anon), not as the table owner.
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
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text) to anon, authenticated;

-- people: coach (football), coach 2 (basketball), parent of trainee 1, stranger, platform admin
insert into auth.users (id, email) values
  ('fd000000-0000-4000-8000-0000000000c0', 'cu-coach@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000c9', 'cu-coach2@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a1', 'cu-parent@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000e1', 'cu-stranger@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000ad', 'cu-admin@test.invalid');
insert into platform_admins (user_id) values ('fd000000-0000-4000-8000-0000000000ad');
insert into coaching_businesses (id, owner_id, name, sport) values
  ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000c0', 'כדורגל', 'football'),
  ('fd000000-0000-4000-8000-0000000000b2', 'fd000000-0000-4000-8000-0000000000c9', 'כדורסל', 'basketball');
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select set_config('t.p1', studio_add_trainee('fd000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('fd000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values (current_setting('t.p1')::uuid, 'fd000000-0000-4000-8000-0000000000a1', 'parent');
insert into coaching_groups (id, business_id, name) values ('fd000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000b1', 'בוקר');
insert into coaching_group_members (group_id, business_id, player_id) values
  ('fd000000-0000-4000-8000-0000000000f1', 'fd000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid);
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('fd000000-0000-4000-8000-0000000000d1', 'fd000000-0000-4000-8000-0000000000b1', 'אימון', now() + interval '2 days', now() + interval '2 days 1 hour', 'פארק', 6);

-- 1. seed: 50 + 50, stable ids, all marked unverified -------------------------------------------
select pg_temp.check((select count(*) from exercises where coach_library and scope = 'iplays' and sport = 'football') = 50, '50 football');
select pg_temp.check((select count(*) from exercises where coach_library and scope = 'iplays' and sport = 'basketball') = 50, '50 basketball');
select pg_temp.check(not exists (select 1 from exercises where coach_library and review_status <> 'pending_review'), 'all unverified');
select pg_temp.check(not exists (select 1 from exercises where coach_library and (video_url is not null and video_url <> '')), 'no invented video links');
select pg_temp.check((select count(distinct (sport, title)) from exercises where coach_library) = 100, 'distinct titles per sport');

-- 2. training groups: owner renames + ends membership; others change nothing ------------------------
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000e1');
update coaching_groups set name = 'פרוץ' where id = 'fd000000-0000-4000-8000-0000000000f1';
update coaching_group_members set left_at = now() where group_id = 'fd000000-0000-4000-8000-0000000000f1';
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a1');
update coaching_groups set name = 'פרוץ' where id = 'fd000000-0000-4000-8000-0000000000f1';
select pg_temp.expect_error($$update coaching_groups set business_id = 'fd000000-0000-4000-8000-0000000000b2' where true$$, 'permission denied');
reset role;
select pg_temp.check((select name from coaching_groups where id = 'fd000000-0000-4000-8000-0000000000f1') = 'בוקר', 'stranger/parent cannot rename');
select pg_temp.check((select left_at is null from coaching_group_members where group_id = 'fd000000-0000-4000-8000-0000000000f1'), 'stranger cannot remove member');
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
update coaching_groups set name = 'בוקר א' where id = 'fd000000-0000-4000-8000-0000000000f1';
update coaching_group_members set left_at = now() where group_id = 'fd000000-0000-4000-8000-0000000000f1';
reset role;
select pg_temp.check((select name from coaching_groups where id = 'fd000000-0000-4000-8000-0000000000f1') = 'בוקר א', 'owner renames');
select pg_temp.check((select left_at is not null from coaching_group_members where group_id = 'fd000000-0000-4000-8000-0000000000f1'), 'owner ends membership (row kept)');

-- 3. punch-card overview: owner only -------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000e1');
select pg_temp.check(studio_business_cards('fd000000-0000-4000-8000-0000000000b1') = '[]'::jsonb, 'stranger sees no cards');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_business_cards('fd000000-0000-4000-8000-0000000000b1') = '[]'::jsonb, 'parent sees no business cards');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select studio_business_cards('fd000000-0000-4000-8000-0000000000b1');

-- 4. library: system exercises only by a platform admin; favourites are private -----------------------
select pg_temp.expect_error($$select save_exercise('c0ac4000-0000-4000-a000-0000000f0001', null, null, '{"title":"פרוץ","category":"fb_ball_control"}'::jsonb)$$, 'not allowed');
select pg_temp.expect_error($$select save_exercise(null, 'iplays', null, '{"title":"חדש","category":"fb_ball_control"}'::jsonb)$$, 'not allowed');
select pg_temp.expect_error($$select set_exercise_review('c0ac4000-0000-4000-a000-0000000f0001', 'approved')$$, 'not');
select pg_temp.expect_error($$update exercises set title = 'פרוץ' where id = 'c0ac4000-0000-4000-a000-0000000f0001'$$, 'permission denied');
select pg_temp.check((select title from exercises where id = 'c0ac4000-0000-4000-a000-0000000f0001') <> 'פרוץ', 'coach cannot update a system exercise directly');
insert into exercise_favorites (exercise_id) values ('c0ac4000-0000-4000-a000-0000000f0001');
select pg_temp.expect_error($$insert into exercise_favorites (user_id, exercise_id) values ('fd000000-0000-4000-8000-0000000000c9', 'c0ac4000-0000-4000-a000-0000000f0002')$$, 'row-level security');
select set_config('t.mine', save_exercise(null, 'personal', null, '{"title":"שלי בבית","category":"fb_ball_control","home_practice":true,"steps":["אחד","שתיים"]}'::jsonb)::text, true);
select set_config('t.notsafe', save_exercise(null, 'personal', null, '{"title":"לא לבית","category":"fb_ball_control","home_practice":false}'::jsonb)::text, true);
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c9');
select pg_temp.check((select count(*) from exercise_favorites) = 0, 'favourites are private');
select pg_temp.check(not exists (select 1 from exercises where id = current_setting('t.mine')::uuid), 'personal exercise is private');
select set_config('t.other', save_exercise(null, 'personal', null, '{"title":"של מאמן 2","category":"bb_dribbling","sport":"basketball","home_practice":true}'::jsonb)::text, true);
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000ad');
select set_exercise_review('c0ac4000-0000-4000-a000-0000000f0003', 'approved');
reset role;
select pg_temp.check((select review_status from exercises where id = 'c0ac4000-0000-4000-a000-0000000f0003') = 'approved', 'admin reviews');
update exercises set review_status = 'pending_review' where id = 'c0ac4000-0000-4000-a000-0000000f0003';

-- 5. plans: phases, rests, limits, duplicate, snapshot ----------------------------------------------
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select set_config('t.plan', studio_save_plan(null, 'fd000000-0000-4000-8000-0000000000b1', jsonb_build_object(
  'title', 'שליטה', 'goal', 'מגע ראשון', 'age_group', '9–12', 'level', 1, 'participants', 6, 'equipment', '["קונוסים"]'::jsonb, 'is_template', true,
  'blocks', jsonb_build_array(
    jsonb_build_object('kind', 'exercise', 'exercise_id', 'c0ac4000-0000-4000-a000-0000000f0001', 'duration_min', 10, 'phase', 'warmup', 'rest_min', 2, 'reps', 30, 'notes', 'לאט'),
    jsonb_build_object('kind', 'break', 'title', 'שתייה', 'duration_min', 3))))::text, true);
select pg_temp.check((studio_plan(current_setting('t.plan')::uuid) ->> 'total_min')::int = 15, 'total includes the rest');
select pg_temp.check((studio_plan(current_setting('t.plan')::uuid) -> 'blocks' -> 0 ->> 'phase') = 'warmup', 'phase kept');
select pg_temp.check((studio_plan(current_setting('t.plan')::uuid) ->> 'is_template')::boolean, 'template kept');
select pg_temp.expect_error($$select studio_save_plan(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title":"x2","blocks":[{"kind":"break","title":"a","duration_min":3,"phase":"party"}]}'::jsonb)$$, 'bad plan');
select pg_temp.expect_error($$select studio_save_plan(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title":"x2","blocks":[{"kind":"break","title":"a","duration_min":3,"rest_min":40}]}'::jsonb)$$, 'bad plan');
select pg_temp.expect_error(format($$select studio_save_plan(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title":"x2","blocks":[{"kind":"exercise","exercise_id":"%s","duration_min":3}]}'::jsonb)$$, current_setting('t.other')), 'exercise not found');
select studio_assign_plan('fd000000-0000-4000-8000-0000000000d1', current_setting('t.plan')::uuid);
select set_config('t.copy', studio_duplicate_plan(current_setting('t.plan')::uuid)::text, true);
select studio_save_plan(current_setting('t.plan')::uuid, null, '{"title":"שליטה 2","blocks":[{"kind":"break","title":"a","duration_min":3}]}'::jsonb);
reset role;
select pg_temp.check((select snapshot ->> 'title' from coaching_plan_assignments where session_id = 'fd000000-0000-4000-8000-0000000000d1') = 'שליטה', 'snapshot unchanged after edit');
select pg_temp.check((select title from coaching_plans where id = current_setting('t.copy')::uuid) = 'שליטה (עותק)'
  and not (select is_template from coaching_plans where id = current_setting('t.copy')::uuid), 'copy is a plain plan');
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000e1');
select pg_temp.check(studio_plan(current_setting('t.plan')::uuid) is null, 'stranger cannot read a plan');
select pg_temp.expect_error($$select studio_duplicate_plan(current_setting('t.plan')::uuid)$$, 'not authorized');

-- 6. run mode: marks and notes only by who runs the session ------------------------------------------
select pg_temp.expect_error($$select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 0, true)$$, 'not authorized');
select pg_temp.check(studio_run_state('fd000000-0000-4000-8000-0000000000d1') is null, 'stranger cannot read run state');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_run_notes('fd000000-0000-4000-8000-0000000000d1', 'x')$$, 'not authorized');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 0, true);
select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 0, true);
select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 1, true);
select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 1, false);
select studio_run_notes('fd000000-0000-4000-8000-0000000000d1', '  טוב  ');
select pg_temp.check(studio_run_state('fd000000-0000-4000-8000-0000000000d1') = '{"done_blocks":[0],"run_notes":"טוב","run_updated_at":null}'::jsonb
  || jsonb_build_object('run_updated_at', studio_run_state('fd000000-0000-4000-8000-0000000000d1') -> 'run_updated_at'), 'marks + notes');
select pg_temp.expect_error($$select studio_run_mark('fd000000-0000-4000-8000-0000000000d1', 99, true)$$, 'bad block');

-- 7. programs: owner only, linked trainee only -------------------------------------------------------
select set_config('t.prog', studio_save_program(null, 'fd000000-0000-4000-8000-0000000000b1', jsonb_build_object(
  'title', 'רגל חלשה', 'player_id', current_setting('t.p1'), 'start_on', current_date, 'end_on', current_date + 27,
  'plan_ids', jsonb_build_array(current_setting('t.plan')), 'home_exercise_ids', jsonb_build_array('c0ac4000-0000-4000-a000-0000000f0001'),
  'baseline', '3 מתוך 10'))::text, true);
select studio_program_progress(current_setting('t.prog')::uuid, '5 מתוך 10');
select pg_temp.check((select jsonb_array_length(progress) from coaching_programs where id = current_setting('t.prog')::uuid) = 1, 'progress note');
select pg_temp.expect_error($$select studio_save_program(null, 'fd000000-0000-4000-8000-0000000000b1', jsonb_build_object('title','x','home_exercise_ids', jsonb_build_array(current_setting('t.notsafe'))))$$, 'exercise not found');
reset role;
insert into players (first_name, last_name) values ('זר', 'ז') returning id \gset out_
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select pg_temp.expect_error(format($$select studio_save_program(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title":"x","player_id":"%s"}'::jsonb)$$, :'out_id'), 'not authorized');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c9');
select pg_temp.expect_error($$select studio_save_program(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title":"x"}'::jsonb)$$, 'not authorized');
select pg_temp.expect_error($$select studio_program_progress(current_setting('t.prog')::uuid, 'x')$$, 'not authorized');
select pg_temp.check((select count(*) from coaching_programs) = 0, 'other coach sees no program');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from coaching_programs) = 0, 'family sees no program');

-- 8. home practice: card copied from a safe exercise; report, feedback, follow-up ---------------------
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
insert into coaching_home_tasks (business_id, player_id, title, due_date, exercise_id, coach_notes, program_id)
values ('fd000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, '', current_date + 6, current_setting('t.mine')::uuid, 'כל יום', current_setting('t.prog')::uuid);
select pg_temp.expect_error($$insert into coaching_home_tasks (business_id, player_id, title, due_date, exercise_id) values ('fd000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'x', current_date, current_setting('t.notsafe')::uuid)$$, 'not marked safe');
select pg_temp.expect_error($$insert into coaching_home_tasks (business_id, player_id, title, due_date, exercise_id) values ('fd000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'x', current_date, current_setting('t.other')::uuid)$$, 'exercise not found');
reset role;
select set_config('t.task', (select id::text from coaching_home_tasks where player_id = current_setting('t.p1')::uuid), true);
select pg_temp.check((select title = 'שלי בבית' and steps = '{אחד,שתיים}' and sport = 'football' and diagram is not null from coaching_home_tasks where id = current_setting('t.task')::uuid), 'card copied');
delete from notification_outbox;
set local role authenticated;
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000e1');
select pg_temp.expect_error($$select studio_home_report(current_setting('t.task')::uuid, 'x', null)$$, 'not authorized');
select pg_temp.check((select count(*) from coaching_home_tasks) = 0, 'stranger sees no task');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$insert into coaching_home_completions (task_id, coach_feedback) values (current_setting('t.task')::uuid, 'כל הכבוד לעצמי')$$, 'permission denied');
select pg_temp.expect_error($$insert into coaching_home_completions (task_id, completed_by) values (current_setting('t.task')::uuid, 'fd000000-0000-4000-8000-0000000000c0')$$, 'permission denied');
select pg_temp.expect_error($$select studio_home_report(current_setting('t.task')::uuid, 'x', 'https://evil.example.com/v')$$, 'check constraint');
select pg_temp.expect_error($$select studio_home_report(current_setting('t.task')::uuid, 'x', 'javascript:alert(1)')$$, 'check constraint');
select studio_home_report(current_setting('t.task')::uuid, 'עשינו', 'https://youtu.be/abc');
select studio_home_report(current_setting('t.task')::uuid, 'עשינו פעמיים', 'https://youtu.be/abc');
select pg_temp.expect_error($$select studio_home_feedback(current_setting('t.task')::uuid, 'יפה')$$, 'not authorized');
select pg_temp.check((select comment from coaching_home_completions) = 'עשינו פעמיים', 'family sees own report');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c0');
select studio_home_feedback(current_setting('t.task')::uuid, 'מעולה');
insert into coaching_home_tasks (business_id, player_id, title, due_date, follow_up_of)
values ('fd000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'המשך', current_date + 7, current_setting('t.task')::uuid);
select pg_temp.expect_error($$insert into coaching_home_tasks (business_id, player_id, title, due_date, follow_up_of) values ('fd000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid, 'x', current_date, current_setting('t.task')::uuid)$$, 'not authorized');
reset role;
select pg_temp.check((select coach_feedback = 'מעולה' and video_url = 'https://youtu.be/abc' from coaching_home_completions), 'feedback saved');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000c0' and title like 'תרגול בית בוצע%') = 2, 'coach told of each report');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000a1' and title like 'משוב על תרגול בית%') = 1, 'family told of feedback');

-- 9. anon can run none of the new functions ---------------------------------------------------------
select pg_temp.check(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
    and p.proname in ('studio_business_cards', 'set_exercise_review', 'my_coach_sport', 'studio_duplicate_plan', 'studio_run_state', 'studio_run_mark',
                      'studio_run_notes', 'studio_save_program', 'studio_program_progress', 'studio_home_report', 'studio_home_feedback',
                      'studio_plan', 'studio_plans', 'studio_save_plan', 'save_exercise', 'copy_exercise')
    and has_function_privilege('anon', p.oid, 'execute')), 'anon cannot execute');
select pg_temp.check(not has_table_privilege('anon', 'coaching_programs', 'select') and not has_table_privilege('anon', 'exercise_favorites', 'select'), 'anon no tables');
rollback;
\echo 'coach upgrade tests passed'
