-- Tests for 20261203130000_studio_coach_updates.sql (run by supabase/tests/run_all.sh).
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
create or replace function pg_temp.n(p_user uuid, p_title text) returns int language sql security definer as $$
  select count(*)::int from notification_outbox where user_id = p_user and title like p_title;
$$;
grant execute on function pg_temp.n(uuid, text) to authenticated;
insert into auth.users (id, email) values
  ('fa000000-0000-4000-8000-0000000000c1', 'cu-coach@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000a1', 'cu-parent-a@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000a2', 'cu-parent-b@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-0000000000c1', 'דני');

set local role authenticated;
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
select set_config('t.p1', studio_add_trainee('fa000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('fa000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'fa000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'fa000000-0000-4000-8000-0000000000a2', 'parent');
set local role authenticated;
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');

-- an open group session: both families; with its note
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity, note) values
  ('fa000000-0000-4000-8000-000000000051', 'fa000000-0000-4000-8000-0000000000b1', 'קבוצת חלוצים', now() + interval '2 days', now() + interval '2 days 1 hour', 'מגרש', 8, 'להגיע עם נעלי ספורט');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a1', 'אימון חדש: קבוצת חלוצים') = 1
  and pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'אימון חדש: קבוצת חלוצים') = 1, 'new session: both families');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a1', 'אימון חדש%') = 1, 'x'); reset role; select pg_temp.check((select body from notification_outbox where user_id = 'fa000000-0000-4000-8000-0000000000a1' and title like 'אימון חדש%') like '%נעלי ספורט%', 'note in the notice'); set local role authenticated;
-- a one-to-one session notifies nobody; booking it tells only that family
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('fa000000-0000-4000-8000-000000000052', 'fa000000-0000-4000-8000-0000000000b1', 'אימון אישי', now() + interval '3 days', now() + interval '3 days 1 hour', 'פארק', 1);
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'אימון חדש: אימון אישי') = 0, 'one-to-one: no broadcast');
reset role;
-- the coach's own request books (as the app's booking RPCs would, run as the coach)
select set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-0000000000c1', true);
insert into coaching_bookings (session_id, business_id, player_id) values
  ('fa000000-0000-4000-8000-000000000052', 'fa000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid);
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a1', 'נקבע אימון לנועם') = 1, 'coach booking: family told');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'נקבע אימון%') = 0, 'coach booking: others not');
-- a family booking (not the coach) sends no such notice
select set_config('request.jwt.claim.sub', 'fa000000-0000-4000-8000-0000000000a2', true);
insert into coaching_bookings (session_id, business_id, player_id) values
  ('fa000000-0000-4000-8000-000000000051', 'fa000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid);
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'נקבע אימון%') = 0, 'family booking: no coach notice');
set local role authenticated;

-- development: family-visible records notify; staff-only ones do not
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
insert into coaching_development (business_id, player_id, kind, title, measured_value, unit, recorded_by) values
  ('fa000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'measurement', 'ספרינט 20 מ׳', 3.8, 'שנ׳', 'fa000000-0000-4000-8000-0000000000c1');
reset role;
select pg_temp.check((select body from notification_outbox where user_id = 'fa000000-0000-4000-8000-0000000000a1' and title = 'מדידה חדשה לנועם') = 'ספרינט 20 מ׳: 3.8 שנ׳', 'measurement notice');
set local role authenticated;
insert into coaching_development (business_id, player_id, kind, title, notes, recorded_by) values
  ('fa000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'feedback', 'דוח אימון · קבוצת חלוצים', 'עבודה טובה על קבלה', 'fa000000-0000-4000-8000-0000000000c1');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a1', 'דוח אימון לנועם') = 1, 'report notice');
insert into coaching_development (business_id, player_id, kind, title, visibility, recorded_by) values
  ('fa000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'feedback', 'הערה פנימית', 'staff', 'fa000000-0000-4000-8000-0000000000c1');
reset role;
select pg_temp.check(not exists (select 1 from notification_outbox where body = 'הערה פנימית'), 'staff-only: no notice');
set local role authenticated;

-- home task and punch card
insert into coaching_home_tasks (business_id, player_id, title, repetitions, due_date) values
  ('fa000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid, 'נגיעות ברגל חלשה', '3×20', current_date + 7);
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'משימה חדשה לבית ליעל') = 1, 'home task notice');
select studio_add_package('fa000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid, 10, 1200, current_date, null, '');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'כרטיסייה חדשה ליעל') = 1, 'punch card notice');

-- the note: booked families told; same note twice: once; families read it
select pg_temp.check(studio_set_session_note('fa000000-0000-4000-8000-000000000051', 'להביא מים') = 1, 'one booked family');
select pg_temp.check(studio_set_session_note('fa000000-0000-4000-8000-000000000051', 'להביא מים') = 0, 'unchanged: nothing');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a2', 'הערה לאימון: קבוצת חלוצים') = 1, 'note notice');
select pg_temp.check(pg_temp.n('fa000000-0000-4000-8000-0000000000a1', 'הערה לאימון%') = 0, 'not booked: no note notice');
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_set_session_note('fa000000-0000-4000-8000-000000000051', 'x')$$, 'not authorized');
select pg_temp.check(studio_family_session_notes() @> '[{"note": "להביא מים"}]'::jsonb, 'family reads the note');
select pg_temp.expect_error($$update coaching_sessions set note = 'x'$$, 'permission denied');
rollback;
