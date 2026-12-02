-- Tests for 20261203160000_studio_calendar_events.sql (run by supabase/tests/run_all.sh).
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
-- d1 = the player (self), a1 = parent, f1 = family follower, c1 = the coach, c2 = another coach, e1 = stranger
insert into auth.users (id, email) values
  ('fc000000-0000-4000-8000-0000000000d1', 'ce-self@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000a1', 'ce-parent@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000f1', 'ce-family@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000c1', 'ce-coach@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000c2', 'ce-coach2@test.invalid'),
  ('fc000000-0000-4000-8000-0000000000e1', 'ce-stranger@test.invalid');
insert into players (id, first_name, last_name, birth_year) values
  ('fc000000-0000-4000-8000-000000000001', 'עומר', 'ל', 2012),
  ('fc000000-0000-4000-8000-000000000002', 'אחר', 'ב', 2012);
insert into player_guardians (player_id, user_id, relation) values
  ('fc000000-0000-4000-8000-000000000001', 'fc000000-0000-4000-8000-0000000000d1', 'self'),
  ('fc000000-0000-4000-8000-000000000001', 'fc000000-0000-4000-8000-0000000000a1', 'parent'),
  ('fc000000-0000-4000-8000-000000000001', 'fc000000-0000-4000-8000-0000000000f1', 'family');
insert into coaching_businesses (id, owner_id, name) values
  ('fc000000-0000-4000-8000-0000000000b1', 'fc000000-0000-4000-8000-0000000000c1', 'דני'),
  ('fc000000-0000-4000-8000-0000000000b2', 'fc000000-0000-4000-8000-0000000000c2', 'רוני');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fc000000-0000-4000-8000-0000000000b1', 'fc000000-0000-4000-8000-000000000001', 'fc000000-0000-4000-8000-0000000000c1');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('fc000000-0000-4000-8000-000000000051', 'fc000000-0000-4000-8000-0000000000b1', 'ריק', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 6),
  ('fc000000-0000-4000-8000-000000000052', 'fc000000-0000-4000-8000-0000000000b1', 'עם נרשם', now() + interval '2 days', now() + interval '2 days 1 hour', 'מגרש', 6),
  ('fc000000-0000-4000-8000-000000000053', 'fc000000-0000-4000-8000-0000000000b1', 'בוטלה הרשמה', now() + interval '3 days', now() + interval '3 days 1 hour', 'מגרש', 6);
insert into coaching_bookings (session_id, business_id, player_id) values
  ('fc000000-0000-4000-8000-000000000052', 'fc000000-0000-4000-8000-0000000000b1', 'fc000000-0000-4000-8000-000000000001'),
  ('fc000000-0000-4000-8000-000000000053', 'fc000000-0000-4000-8000-0000000000b1', 'fc000000-0000-4000-8000-000000000001');
update coaching_bookings set status = 'cancelled', cancelled_at = now() where session_id = 'fc000000-0000-4000-8000-000000000053';

set local role authenticated;
-- the player adds an extra training of their own
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000d1');
select set_config('ce.ev', studio_save_event(null, 'fc000000-0000-4000-8000-000000000001', 'training', 'ריצה בפארק',
  date_trunc('hour', now()) + interval '1 day 18 hours', 45, 'פארק הירקון', '')::text, true);
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 1, 'self sees own item');
select pg_temp.check((select ends_at - starts_at from studio_family_events(now(), now() + interval '7 days')) = interval '45 minutes', 'duration kept');
select pg_temp.check((select first_name from studio_family_events(now(), now() + interval '7 days')) = 'עומר', 'first name');
select pg_temp.expect_error($$select studio_save_event(null, 'fc000000-0000-4000-8000-000000000001', 'training', 'x', now(), 30)$$, 'check');
select pg_temp.expect_error($$select studio_save_event(null, 'fc000000-0000-4000-8000-000000000001', 'party', 'מסיבה', now(), 30)$$, 'check');
select pg_temp.expect_error($$select studio_save_event(null, 'fc000000-0000-4000-8000-000000000001', 'training', 'ארוך', now(), 601)$$, 'bad time');
select pg_temp.expect_error($$select studio_save_event(null, 'fc000000-0000-4000-8000-000000000002', 'training', 'לא שלי', now(), 30)$$, 'not allowed');
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '90 days')) = 0, 'range capped');
-- the table itself is closed
select pg_temp.expect_error($$select count(*) from studio_player_events$$, 'permission denied');

-- the parent sees it and edits it; cannot move it to another child
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 1, 'parent sees item');
select studio_save_event(current_setting('ce.ev')::uuid, null, 'fitness', 'חדר כושר', date_trunc('hour', now()) + interval '2 days 17 hours', 60, '', 'עם אבא');
select pg_temp.check((select title || kind || note from studio_family_events(now(), now() + interval '7 days')) = 'חדר כושרfitnessעם אבא', 'edited');
select pg_temp.expect_error(format($$select studio_save_event(%L, 'fc000000-0000-4000-8000-000000000002', 'training', 'הזזה', now(), 30)$$, current_setting('ce.ev')), 'not allowed');

-- a follower, a coach and a stranger see nothing and cannot touch it
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000f1');
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 0, 'follower sees nothing');
select pg_temp.expect_error(format($$select studio_remove_event(%L)$$, current_setting('ce.ev')), 'not allowed');
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 0, 'coach sees nothing');
select pg_temp.expect_error(format($$select studio_save_event(%L, null, 'training', 'שינוי', now(), 30)$$, current_setting('ce.ev')), 'not allowed');
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000e1');
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 0, 'stranger sees nothing');

-- the player removes it (soft)
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000d1');
select studio_remove_event(current_setting('ce.ev')::uuid);
select pg_temp.check((select count(*) from studio_family_events(now(), now() + interval '7 days')) = 0, 'removed');
select pg_temp.expect_error(format($$select studio_remove_event(%L)$$, current_setting('ce.ev')), 'not found');

-- the coach deletes a session nobody booked; not one with a booking, even a cancelled one
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_delete_session('fc000000-0000-4000-8000-000000000051')$$, 'not authorized');
select pg_temp.as_user('fc000000-0000-4000-8000-0000000000c1');
select studio_delete_session('fc000000-0000-4000-8000-000000000051');
select pg_temp.check(not exists (select 1 from coaching_sessions where id = 'fc000000-0000-4000-8000-000000000051'), 'empty session deleted');
select pg_temp.expect_error($$select studio_delete_session('fc000000-0000-4000-8000-000000000052')$$, 'session in use');
select pg_temp.expect_error($$select studio_delete_session('fc000000-0000-4000-8000-000000000053')$$, 'session in use');
select pg_temp.expect_error($$select studio_delete_session('fc000000-0000-4000-8000-000000000051')$$, 'not found');
select pg_temp.check((select count(*) from coaching_sessions where business_id = 'fc000000-0000-4000-8000-0000000000b1') = 2, 'others kept');
reset role;
select pg_temp.check((select count(*) from coaching_bookings where business_id = 'fc000000-0000-4000-8000-0000000000b1') = 2, 'bookings kept');
select pg_temp.check((select count(*) from studio_player_events where player_id = 'fc000000-0000-4000-8000-000000000001') = 1, 'soft removed row kept');
rollback;
