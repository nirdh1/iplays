-- Tests for 20261203170000_studio_club_staff.sql (run by supabase/tests/run_all.sh).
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
-- o1 = club owner (Danny), k1 = coach on the staff, k2 = another coach, a1 = parent of p1, a2 = parent of p2
insert into auth.users (id, email) values
  ('fd000000-0000-4000-8000-0000000000a0', 'cs-owner@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000c1', 'cs-coach@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000c2', 'cs-coach2@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a1', 'cs-parent@test.invalid'),
  ('fd000000-0000-4000-8000-0000000000a2', 'cs-parent2@test.invalid');
update profiles set full_name = 'יוסי מאמן' where id = 'fd000000-0000-4000-8000-0000000000c1';
insert into players (id, first_name, last_name, birth_year) values
  ('fd000000-0000-4000-8000-000000000001', 'רון', 'א', 2013),
  ('fd000000-0000-4000-8000-000000000002', 'גל', 'ב', 2013);
insert into player_guardians (player_id, user_id, relation) values
  ('fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-0000000000a1', 'parent'),
  ('fd000000-0000-4000-8000-000000000002', 'fd000000-0000-4000-8000-0000000000a2', 'parent');
insert into coaching_businesses (id, owner_id, name) values
  ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000a0', 'המועדון של דני'),
  ('fd000000-0000-4000-8000-0000000000b2', 'fd000000-0000-4000-8000-0000000000c1', 'יוסי פרטי');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-0000000000a0'),
  ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000002', 'fd000000-0000-4000-8000-0000000000a0');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity, price) values
  ('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-0000000000b1', 'שוערים', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 6, 120),
  ('fd000000-0000-4000-8000-000000000052', 'fd000000-0000-4000-8000-0000000000b1', 'חלוצים', now() + interval '2 days', now() + interval '2 days 1 hour', 'מגרש', 6, 120);
insert into coaching_bookings (session_id, business_id, player_id) values
  ('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000001'),
  ('fd000000-0000-4000-8000-000000000052', 'fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000002');
insert into coaching_plans (id, business_id, title, blocks) values
  ('fd000000-0000-4000-8000-000000000071', 'fd000000-0000-4000-8000-0000000000b1', 'מערך מועדון', '[{"kind": "break", "title": "שתייה", "duration_min": 5}]'::jsonb);

set local role authenticated;
-- the owner invites; another coach cannot invite for the club
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_staff_invite('fd000000-0000-4000-8000-0000000000b1')$$, 'not authorized');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a0');
select set_config('cs.tok', studio_staff_invite('fd000000-0000-4000-8000-0000000000b1')::text, true);
select pg_temp.check(jsonb_array_length(studio_staff('fd000000-0000-4000-8000-0000000000b1') -> 'invites') = 1, 'invite listed');
select pg_temp.expect_error(format($$select studio_staff_accept(%L)$$, current_setting('cs.tok')), 'own club');
select pg_temp.expect_error($$select studio_assign_coach('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-0000000000c1')$$, 'not on staff');

-- the coach joins
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_staff_invite_name(current_setting('cs.tok')::uuid) = 'המועדון של דני', 'invite name');
select studio_staff_accept(current_setting('cs.tok')::uuid);
select pg_temp.check(studio_my_clubs() -> 0 ->> 'name' = 'המועדון של דני', 'my clubs');
select pg_temp.check(studio_staff('fd000000-0000-4000-8000-0000000000b1') is null, 'staff cannot list the staff');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error(format($$select studio_staff_accept(%L)$$, current_setting('cs.tok')), 'invite unavailable');
select pg_temp.check(jsonb_array_length(studio_my_clubs()) = 0, 'other coach has no club');

-- the owner sees the coach and assigns the goalkeepers session
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a0');
select pg_temp.check(studio_staff('fd000000-0000-4000-8000-0000000000b1') -> 'staff' -> 0 ->> 'name' = 'יוסי מאמן', 'staff listed by name');
select pg_temp.check(jsonb_array_length(studio_staff('fd000000-0000-4000-8000-0000000000b1') -> 'invites') = 0, 'used invite gone');
select studio_assign_coach('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-0000000000c1');
select pg_temp.check((studio_staff('fd000000-0000-4000-8000-0000000000b1') -> 'staff' -> 0 ->> 'sessions_ahead')::int = 1, 'one session ahead');
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fd000000-0000-4000-8000-0000000000c1' and title like 'שובצת לאימון%') = 1, 'coach told');
set local role authenticated;

-- the coach: only their session, no price, no other club players
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c1');
select pg_temp.check(jsonb_array_length(studio_staff_sessions(null, now(), now() + interval '7 days')) = 1, 'one club session');
select pg_temp.check((studio_staff_sessions(null, now(), now() + interval '7 days') -> 0 ->> 'title') = 'שוערים', 'the assigned one');
select pg_temp.check(not (studio_staff_sessions(null, now(), now() + interval '7 days') -> 0 ? 'price'), 'no price');
select pg_temp.check((studio_staff_sessions(null, now(), now() + interval '7 days') -> 0 ->> 'booked')::int = 1, 'booked count');
select pg_temp.check(studio_run_session('fd000000-0000-4000-8000-000000000051') ->> 'title' = 'שוערים', 'run session');
select pg_temp.check(not (studio_run_session('fd000000-0000-4000-8000-000000000051') ? 'price'), 'run session no price');
select pg_temp.check(studio_run_session('fd000000-0000-4000-8000-000000000052') is null, 'not their session');
select pg_temp.check((select count(*) from coaching_sessions where business_id = 'fd000000-0000-4000-8000-0000000000b1') = 0, 'no direct table read (prices)');
select pg_temp.check((select count(*) from coaching_attendance('fd000000-0000-4000-8000-000000000051')) = 1, 'sees own session players');
select pg_temp.check((select count(*) from coaching_attendance('fd000000-0000-4000-8000-000000000052')) = 0, 'not other session players');
select set_coaching_attendance('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-000000000001', 'present');
select pg_temp.expect_error($$select set_coaching_attendance('fd000000-0000-4000-8000-000000000052', 'fd000000-0000-4000-8000-000000000002', 'present')$$, 'not authorized');
select studio_set_session_note('fd000000-0000-4000-8000-000000000051', 'להביא כפפות');
select pg_temp.expect_error($$select studio_set_session_note('fd000000-0000-4000-8000-000000000052', 'x')$$, 'not authorized');
-- plans: reads the club's, assigns to their session only, cannot write plans
select pg_temp.check(jsonb_array_length(studio_plans('fd000000-0000-4000-8000-0000000000b1')) = 1, 'club plans');
select pg_temp.check(studio_plan('fd000000-0000-4000-8000-000000000071') ->> 'title' = 'מערך מועדון', 'club plan');
select studio_assign_plan('fd000000-0000-4000-8000-000000000051', 'fd000000-0000-4000-8000-000000000071');
select pg_temp.expect_error($$select studio_assign_plan('fd000000-0000-4000-8000-000000000052', 'fd000000-0000-4000-8000-000000000071')$$, 'not authorized');
select pg_temp.check(jsonb_array_length(studio_session_plans('fd000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days')) = 1, 'own session plan');
select pg_temp.expect_error($$select studio_save_plan(null, 'fd000000-0000-4000-8000-0000000000b1', '{"title": "שלי", "blocks": []}'::jsonb)$$, 'not authorized');
-- the training report for their player only
insert into coaching_development (business_id, player_id, kind, title, notes, visibility)
values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000001', 'feedback', 'עבודת ידיים', '', 'family');
select pg_temp.check((select count(*) from coaching_development where player_id = 'fd000000-0000-4000-8000-000000000001') = 1, 'reads own player dev');
select pg_temp.expect_error($$insert into coaching_development (business_id, player_id, kind, title, notes, visibility)
  values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000002', 'feedback', 'x', '', 'family')$$, 'row-level security');
insert into coaching_home_tasks (business_id, player_id, title, instructions, repetitions, due_date)
values ('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-000000000001', 'קפיצות', '', '3x10', current_date + 3);
-- owner-only actions stay owner-only
select pg_temp.expect_error($$select cancel_coaching_session('fd000000-0000-4000-8000-000000000051', '')$$, 'not authorized');
select pg_temp.expect_error($$select studio_delete_session('fd000000-0000-4000-8000-000000000051')$$, 'not authorized');
select pg_temp.expect_error($$select studio_assign_coach('fd000000-0000-4000-8000-000000000052', 'fd000000-0000-4000-8000-0000000000c1')$$, 'not authorized');
-- another coach sees nothing
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_attendance('fd000000-0000-4000-8000-000000000051')) = 0, 'other coach no players');
select pg_temp.check(studio_plan('fd000000-0000-4000-8000-000000000071') is null, 'other coach no plan');
select pg_temp.check((select count(*) from coaching_development where business_id = 'fd000000-0000-4000-8000-0000000000b1') = 0, 'other coach no dev');

-- the owner still does everything and sees the coach's report
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000a0');
select pg_temp.check((select count(*) from coaching_attendance('fd000000-0000-4000-8000-000000000052')) = 1, 'owner sees all');
select pg_temp.check((select count(*) from coaching_development where business_id = 'fd000000-0000-4000-8000-0000000000b1') = 1, 'owner sees report');
select pg_temp.check(jsonb_array_length(studio_session_plans('fd000000-0000-4000-8000-0000000000b1', now(), now() + interval '7 days')) = 1, 'owner sees plans');
-- the owner removes the coach: the coming session goes back to the owner
select pg_temp.check(studio_staff_remove('fd000000-0000-4000-8000-0000000000b1', 'fd000000-0000-4000-8000-0000000000c1') = 1, 'one session back');
select pg_temp.as_user('fd000000-0000-4000-8000-0000000000c1');
select pg_temp.check(jsonb_array_length(studio_my_clubs()) = 0, 'removed: no club');
select pg_temp.check((select count(*) from coaching_attendance('fd000000-0000-4000-8000-000000000051')) = 0, 'removed: no players');
select pg_temp.check((select count(*) from coaching_development where business_id = 'fd000000-0000-4000-8000-0000000000b1') = 0, 'removed: no dev');
reset role;
select pg_temp.check((select coach_user_id from coaching_sessions where id = 'fd000000-0000-4000-8000-000000000051') is null, 'unassigned');
select pg_temp.check((select count(*) from coaching_development where business_id = 'fd000000-0000-4000-8000-0000000000b1') = 1, 'report kept');
rollback;
