-- Tests for 20261130200000_studio_pro.sql (run by supabase/tests/run_all.sh after all migrations).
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

-- seed (as the table owner): a coach, a parent, 40 players born 2014, a team of 12
insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000000c1', 'pro-coach@test.invalid'),
  ('d0000000-0000-4000-8000-0000000000a1', 'pro-parent@test.invalid'),
  ('d0000000-0000-4000-8000-0000000000d1', 'pro-stranger@test.invalid');
insert into coaching_businesses (id, owner_id, name, sport)
values ('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-0000000000c1', 'Pro', 'basketball');
insert into teams (id, name, created_by) values ('d0000000-0000-4000-8000-0000000000e1', 'קבוצה', 'd0000000-0000-4000-8000-0000000000c1');
insert into players (id, first_name, last_name, birth_year)
select ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid, 'P' || g, 'X', 2014 from generate_series(1, 40) g;
insert into player_guardians (player_id, user_id, relation)
values ('d0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000a1', 'parent');
insert into player_assignments (player_id, team_id, created_by)
select ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid, 'd0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000c1'
from generate_series(1, 12) g;
insert into coaching_player_links (business_id, player_id, approved_by)
select 'd0000000-0000-4000-8000-0000000000b1', ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid, 'd0000000-0000-4000-8000-0000000000c1'
from generate_series(1, 40) g;
-- sprint: player g ran 3.0 + g/100 s (player 1 fastest); player 1 also has an older, slower run
insert into coaching_development (business_id, player_id, kind, title, measured_value, unit, recorded_by)
select 'd0000000-0000-4000-8000-0000000000b1', ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid,
       'measurement', 'ספרינט 20 מ׳', 3.0 + g / 100.0, 'שנ׳', 'd0000000-0000-4000-8000-0000000000c1'
from generate_series(1, 40) g;
insert into coaching_development (business_id, player_id, kind, title, measured_value, unit, recorded_by)
values ('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000001', 'measurement', 'ספרינט 20 מ׳', 3.9, 'שנ׳', 'd0000000-0000-4000-8000-0000000000c1'),
       ('d0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000001', 'measurement', 'משקל', 40, 'ק"ג', 'd0000000-0000-4000-8000-0000000000c1');
-- weight for 40 players too: must never be compared
insert into coaching_development (business_id, player_id, kind, title, measured_value, unit, recorded_by)
select 'd0000000-0000-4000-8000-0000000000b1', ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid,
       'measurement', 'משקל', 30 + g, 'ק"ג', 'd0000000-0000-4000-8000-0000000000c1'
from generate_series(2, 40) g;
-- a past session: players 1..5 booked; 1 present; 2..4 present (teammates); 5 absent
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity)
values ('d0000000-0000-4000-8000-0000000000f1', 'd0000000-0000-4000-8000-0000000000b1', 'S', now() - interval '3 days', now() - interval '3 days' + interval '1 hour', 'V', 10),
       ('d0000000-0000-4000-8000-0000000000f2', 'd0000000-0000-4000-8000-0000000000b1', 'S', now() - interval '10 days', now() - interval '10 days' + interval '1 hour', 'V', 10),
       ('d0000000-0000-4000-8000-0000000000f3', 'd0000000-0000-4000-8000-0000000000b1', 'S', now() - interval '20 days', now() - interval '20 days' + interval '1 hour', 'V', 10);
insert into coaching_bookings (session_id, business_id, player_id, attendance)
select 'd0000000-0000-4000-8000-0000000000f1', 'd0000000-0000-4000-8000-0000000000b1', ('d0000000-0000-4000-8000-0000000' || lpad(g::text, 5, '0'))::uuid,
       case when g = 5 then 'absent' else 'present' end
from generate_series(1, 5) g;
insert into coaching_bookings (session_id, business_id, player_id, attendance) values
  ('d0000000-0000-4000-8000-0000000000f2', 'd0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000001', 'late'),
  ('d0000000-0000-4000-8000-0000000000f3', 'd0000000-0000-4000-8000-0000000000b1', 'd0000000-0000-4000-8000-000000000001', 'absent');

set local role authenticated;

-- coach: roster with numbers; a stranger sees nothing
select pg_temp.as_user('d0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from studio_roster('d0000000-0000-4000-8000-0000000000b1')) = 40, 'coach roster');
select pg_temp.as_user('d0000000-0000-4000-8000-0000000000d1');
select pg_temp.check((select count(*) from studio_roster('d0000000-0000-4000-8000-0000000000b1')) = 0, 'stranger roster empty');
select pg_temp.expect_error($$select * from studio_player_summary('d0000000-0000-4000-8000-000000000001')$$, 'not authorized');
select pg_temp.expect_error($$select * from studio_cohort_bands('d0000000-0000-4000-8000-000000000001')$$, 'not authorized');
select pg_temp.expect_error($$select studio_team_private_count('d0000000-0000-4000-8000-000000000001')$$, 'not authorized');
select pg_temp.expect_error($$select studio_set_player_card('d0000000-0000-4000-8000-000000000001', 7, 'x')$$, 'not authorized');

-- parent
select pg_temp.as_user('d0000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from studio_children()) = 1, 'parent sees own child');
select pg_temp.check((select attended from studio_player_summary('d0000000-0000-4000-8000-000000000001')) = 2, 'attended = present + late');
select pg_temp.check((select past_sessions from studio_player_summary('d0000000-0000-4000-8000-000000000001')) = 3, 'past sessions');
select pg_temp.check((select streak from studio_player_summary('d0000000-0000-4000-8000-000000000001')) = 2, 'streak stops at the absence');
-- fastest of 40 (best of own runs counts) -> top 10%; weight never compared
select pg_temp.check((select band from studio_cohort_bands('d0000000-0000-4000-8000-000000000001') where title = 'ספרינט 20 מ׳') = 'top10', 'sprint band');
select pg_temp.check((select cohort from studio_cohort_bands('d0000000-0000-4000-8000-000000000001') where title = 'ספרינט 20 מ׳') = 40, 'cohort size');
select pg_temp.check(not exists (select 1 from studio_cohort_bands('d0000000-0000-4000-8000-000000000001') where title = 'משקל'), 'weight never compared');
-- 3 teammates (2,3,4) booked in the last 14 days, team of 12 -> 3
select pg_temp.check(studio_team_private_count('d0000000-0000-4000-8000-000000000001') = 4, 'teammates training privately (2,3,4,5 booked)');
-- the card: a teamless number is not set for a child who has a team; position is
select studio_set_player_card('d0000000-0000-4000-8000-000000000001', 7, 'חלוץ');
reset role;
select pg_temp.check((select position from players where id = 'd0000000-0000-4000-8000-000000000001') = 'חלוץ', 'position saved');
select pg_temp.check((select shirt_number from players where id = 'd0000000-0000-4000-8000-000000000001') is null, 'team number not overwritten');

-- small cohort: under 30 measured -> no band
delete from coaching_development where player_id in (select id from players where first_name ~ '^P(1[0-9]|2[0-9]|3[0-9]|40)$') and title = 'ספרינט 20 מ׳';
set local role authenticated;
select pg_temp.as_user('d0000000-0000-4000-8000-0000000000a1');
select pg_temp.check(not exists (select 1 from studio_cohort_bands('d0000000-0000-4000-8000-000000000001')), 'no band under 30');
-- small team private count: fewer than 3 -> null
reset role;
delete from coaching_bookings where player_id in ('d0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000005');
set local role authenticated;
select pg_temp.as_user('d0000000-0000-4000-8000-0000000000a1');
select pg_temp.check(studio_team_private_count('d0000000-0000-4000-8000-000000000001') is null, 'under 3 teammates hidden');
rollback;
\echo 'studio pro tests passed'
