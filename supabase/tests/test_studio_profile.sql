-- Tests for 20261201100000_studio_profile.sql (run by supabase/tests/run_all.sh).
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

-- c1 coach, c2 other coach, a1 parent of p1 (member of team t1), a2 parent of p2 (not booked)
insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-0000000000c1', 'prof-coach@test.invalid'),
  ('f0000000-0000-4000-8000-0000000000c2', 'prof-other@test.invalid'),
  ('f0000000-0000-4000-8000-0000000000a1', 'prof-parent@test.invalid'),
  ('f0000000-0000-4000-8000-0000000000a2', 'prof-parent2@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f0000000-0000-4000-8000-0000000000b1', 'f0000000-0000-4000-8000-0000000000c1', 'Prof'),
  ('f0000000-0000-4000-8000-0000000000b2', 'f0000000-0000-4000-8000-0000000000c2', 'Other');
insert into teams (id, name, created_by) values ('f0000000-0000-4000-8000-0000000000e1', 'הפועל', 'f0000000-0000-4000-8000-0000000000a1');
insert into players (id, first_name, last_name, birth_year) values
  ('f0000000-0000-4000-8000-000000000001', 'A', 'B', 2014),
  ('f0000000-0000-4000-8000-000000000002', 'C', 'D', 2014);
insert into player_guardians (player_id, user_id, relation) values
  ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000a1', 'parent'),
  ('f0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-0000000000a2', 'parent');
insert into player_assignments (player_id, team_id) values ('f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000e1');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('f0000000-0000-4000-8000-0000000000b1', 'f0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-0000000000c1'),
  ('f0000000-0000-4000-8000-0000000000b1', 'f0000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-0000000000c1');
insert into team_members (team_id, user_id, role) values ('f0000000-0000-4000-8000-0000000000e1', 'f0000000-0000-4000-8000-0000000000a1', 'parent');
-- a new game notifies the team: needs the repaired notification kinds (20261201090000)
insert into team_matches (id, team_id, starts_at, opponent, venue) values
  ('f0000000-0000-4000-8000-0000000000d1', 'f0000000-0000-4000-8000-0000000000e1', now() + interval '3 days', 'מכבי', 'מגרש סודי');
insert into training_sessions (id, team_id, starts_at) values ('f0000000-0000-4000-8000-0000000000d2', 'f0000000-0000-4000-8000-0000000000e1', now() + interval '1 day');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('f0000000-0000-4000-8000-0000000000f1', 'f0000000-0000-4000-8000-0000000000b1', 'אימון', now() - interval '2 hours', now() - interval '1 hour', 'פארק', 6);
insert into coaching_bookings (session_id, business_id, player_id) values
  ('f0000000-0000-4000-8000-0000000000f1', 'f0000000-0000-4000-8000-0000000000b1', 'f0000000-0000-4000-8000-000000000001');

set local role authenticated;

-- the parent edits the card: foot, position, number
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000a1');
select studio_set_player_profile('f0000000-0000-4000-8000-000000000001', 9, 'חלוץ', 'left');
select pg_temp.expect_error($$select studio_set_player_profile('f0000000-0000-4000-8000-000000000001', 9, 'חלוץ', 'up')$$, 'bad strong foot');
select pg_temp.expect_error($$select studio_set_player_profile('f0000000-0000-4000-8000-000000000002', 9, 'חלוץ', 'left')$$, 'not authorized');
select pg_temp.check((studio_child_profile('f0000000-0000-4000-8000-000000000001')->>'strong_foot') = 'left', 'foot saved');
select pg_temp.check(jsonb_array_length(studio_child_profile('f0000000-0000-4000-8000-000000000001')->'teams') = 1, 'team listed');
select pg_temp.check((studio_child_profile('f0000000-0000-4000-8000-000000000001')->'teams'->0->>'member')::boolean, 'parent is member');
select pg_temp.check(jsonb_array_length(studio_child_profile('f0000000-0000-4000-8000-000000000001')->'events') = 2, 'training + game for rides');
-- a ride offered: summary counts it
select offer_ride('training', 'f0000000-0000-4000-8000-0000000000d2', 'both', 3, null, 'כיכר', '');
select pg_temp.check((select (e->>'free_seats')::int from jsonb_array_elements(studio_child_profile('f0000000-0000-4000-8000-000000000001')->'events') e where e->>'kind' = 'training') = 3, 'free seats');

-- another parent cannot read this child's profile
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_child_profile('f0000000-0000-4000-8000-000000000001')$$, 'not authorized');
select pg_temp.check(jsonb_array_length(studio_child_profile('f0000000-0000-4000-8000-000000000002')->'events') = 0, 'no team, no events');

-- coach: squad mix and the trainees' games (no venue)
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select strong_foot from studio_roster_profile('f0000000-0000-4000-8000-0000000000b1') where player_id = 'f0000000-0000-4000-8000-000000000001') = 'left', 'coach sees foot');
select pg_temp.check((select count(*) from studio_roster_profile('f0000000-0000-4000-8000-0000000000b1')) = 2, 'two trainees');
select pg_temp.check((select count(*) from studio_roster_games('f0000000-0000-4000-8000-0000000000b1', 14)) = 1, 'one game');
select pg_temp.check((select opponent from studio_roster_games('f0000000-0000-4000-8000-0000000000b1', 14)) = 'מכבי', 'opponent');
select pg_temp.check((select count(*) from studio_roster_games('f0000000-0000-4000-8000-0000000000b1', 1)) = 0, 'window respected');
-- other coach sees nothing
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from studio_roster_profile('f0000000-0000-4000-8000-0000000000b1')) = 0, 'other coach: no roster');
select pg_temp.check((select count(*) from studio_roster_games('f0000000-0000-4000-8000-0000000000b1', 14)) = 0, 'other coach: no games');

-- session album: owner adds with consent and a valid link
select pg_temp.expect_error($$select studio_add_session_album('f0000000-0000-4000-8000-0000000000f1', 'x', 'google_photos', 'https://photos.app.goo.gl/abc', true, 'v1')$$, 'not authorized');
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_add_session_album('f0000000-0000-4000-8000-0000000000f1', 'x', 'google_photos', 'https://photos.app.goo.gl/abc', false, 'v1')$$, 'consent required');
select pg_temp.expect_error($$select studio_add_session_album('f0000000-0000-4000-8000-0000000000f1', 'x', 'google_photos', 'https://evil.example/abc', true, 'v1')$$, 'bad link');
select studio_add_session_album('f0000000-0000-4000-8000-0000000000f1', 'תמונות', 'google_photos', 'https://photos.app.goo.gl/abc', true, 'v1');
select pg_temp.check((select count(*) from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')) = 1, 'coach sees album');
select pg_temp.expect_error($$select * from coaching_session_albums$$, 'permission denied');
-- booked family sees it; family of an unbooked player does not
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')) = 1, 'booked family sees album');
select pg_temp.check((select count(*) from studio_player_albums('f0000000-0000-4000-8000-000000000001')) = 1, 'player albums');
select pg_temp.expect_error($$select studio_remove_session_album((select id from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')))$$, 'not authorized');
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000a2');
select pg_temp.check((select count(*) from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')) = 0, 'unbooked family sees nothing');
select pg_temp.check((select count(*) from studio_player_albums('f0000000-0000-4000-8000-000000000001')) = 0, 'not my child');
-- coach removes: hidden, row kept
select pg_temp.as_user('f0000000-0000-4000-8000-0000000000c1');
select studio_remove_session_album((select id from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')));
select pg_temp.check((select count(*) from studio_session_albums('f0000000-0000-4000-8000-0000000000f1')) = 0, 'removed hidden');
reset role;
select pg_temp.check((select count(*) from coaching_session_albums where removed_at is not null) = 1, 'row kept');
rollback;
