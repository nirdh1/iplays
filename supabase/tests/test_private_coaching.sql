-- RLS and RPC tests for private coaching (20261130120000..20261130180000).
-- Runs on the local test database after all migrations (supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('c0000000-0000-4000-8000-0000000000c1', 'coach-a@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000c2', 'coach-b@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000a1', 'parent-1@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000a2', 'parent-2@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000a3', 'adult-athlete@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000f1', 'family-follower@test.invalid'),
  ('c0000000-0000-4000-8000-0000000000d1', 'stranger@test.invalid')
on conflict do nothing;
insert into players (id, first_name, last_name, birth_year) values
  ('c0000000-0000-4000-8000-00000000aa01', 'דני', 'א', 2015),
  ('c0000000-0000-4000-8000-00000000aa02', 'יוסי', 'ב', 2015),
  ('c0000000-0000-4000-8000-00000000aa03', 'גל', 'ג', 2005);
insert into player_guardians (player_id, user_id, relation) values
  ('c0000000-0000-4000-8000-00000000aa01', 'c0000000-0000-4000-8000-0000000000a1', 'parent'),
  ('c0000000-0000-4000-8000-00000000aa02', 'c0000000-0000-4000-8000-0000000000a2', 'parent'),
  ('c0000000-0000-4000-8000-00000000aa03', 'c0000000-0000-4000-8000-0000000000a3', 'self'),
  ('c0000000-0000-4000-8000-00000000aa01', 'c0000000-0000-4000-8000-0000000000f1', 'family');

create temp table ids (k text primary key, id uuid);
grant all on ids to authenticated, anon;
create or replace function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u::text, true);
$$;
create or replace function pg_temp.expect_error(p_sql text, p_msg text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if position(p_msg in sqlerrm) = 0 then raise exception 'expected "%" got "%"', p_msg, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" for: %', p_msg, p_sql;
end $$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.expect_error(text, text), pg_temp.check(boolean, text) to authenticated, anon;

set local role authenticated;

-- coach A opens a business and an invite (max 2 uses); coach B opens another
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
insert into coaching_businesses (id, name) values ('c0000000-0000-4000-8000-0000000000b1', 'עסק A');
insert into ids select 'inviteA', create_coaching_invite_v2('c0000000-0000-4000-8000-0000000000b1', 2);
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
insert into coaching_businesses (id, name) values ('c0000000-0000-4000-8000-0000000000b2', 'עסק B');
insert into ids select 'inviteB', create_coaching_invite('c0000000-0000-4000-8000-0000000000b2');
select pg_temp.expect_error($$select create_coaching_invite('c0000000-0000-4000-8000-0000000000b1')$$, 'not authorized');

-- the invite name is readable before sign-in
reset role; set local role anon;
select pg_temp.check(coaching_invite_name((select id from ids where k = 'inviteA')) = 'עסק A', 'anon sees invite name');
reset role; set local role authenticated;

-- a stranger cannot link someone else's child; a family follower cannot either
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000d1');
select pg_temp.expect_error($$select accept_coaching_invite((select id from ids where k='inviteA'), 'c0000000-0000-4000-8000-00000000aa01')$$, 'not authorized');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000f1');
select pg_temp.expect_error($$select accept_coaching_invite((select id from ids where k='inviteA'), 'c0000000-0000-4000-8000-00000000aa01')$$, 'not authorized');

-- parents and an adult athlete accept; the 3rd use of a 2-use invite fails
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select accept_coaching_invite((select id from ids where k = 'inviteA'), 'c0000000-0000-4000-8000-00000000aa01');
select accept_coaching_invite((select id from ids where k = 'inviteB'), 'c0000000-0000-4000-8000-00000000aa01');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a3');
select accept_coaching_invite((select id from ids where k = 'inviteA'), 'c0000000-0000-4000-8000-00000000aa03');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select accept_coaching_invite((select id from ids where k='inviteA'), 'c0000000-0000-4000-8000-00000000aa02')$$, 'invalid invite');
-- coach A issues a new invite, revokes it, then a fresh one works
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
insert into ids select 'inviteA2', create_coaching_invite('c0000000-0000-4000-8000-0000000000b1');
select revoke_coaching_invite((select id from ids where k = 'inviteA2'));
select pg_temp.check(coaching_invite_name((select id from ids where k = 'inviteA2')) is null, 'revoked invite has no name');
insert into ids select 'inviteA3', create_coaching_invite('c0000000-0000-4000-8000-0000000000b1');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select accept_coaching_invite((select id from ids where k='inviteA2'), 'c0000000-0000-4000-8000-00000000aa02')$$, 'invalid invite');
select accept_coaching_invite((select id from ids where k = 'inviteA3'), 'c0000000-0000-4000-8000-00000000aa02');
-- coach B cannot revoke coach A's invite
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select revoke_coaching_invite((select id from ids where k='inviteA3'))$$, 'not authorized');

-- roster and tenant isolation
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from coaching_roster('c0000000-0000-4000-8000-0000000000b1')) = 3, 'A roster = 3');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_roster('c0000000-0000-4000-8000-0000000000b1')) = 0, 'B cannot read A roster');
select pg_temp.check((select count(*) from coaching_roster('c0000000-0000-4000-8000-0000000000b2')) = 1, 'B roster = 1');

-- sessions: capacity 2, one in the past via direct insert
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-0000000000b1', 'חלוצים', now() + interval '1 day', now() + interval '1 day 1 hour', 'מגרש', 2),
  ('c0000000-0000-4000-8000-0000000000e2', 'c0000000-0000-4000-8000-0000000000b1', 'אישי', now() + interval '2 day', now() + interval '2 day 1 hour', 'מגרש', 5);
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_sessions) = 0, 'B cannot see A sessions');
select pg_temp.expect_error($$insert into coaching_sessions (business_id, title, starts_at, ends_at, venue, capacity) values ('c0000000-0000-4000-8000-0000000000b1','x',now()+interval '1 day',now()+interval '1 day 1 hour','v',3)$$, 'row-level security');

-- booking: two book, third is full; cancel frees a seat; re-book works
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-00000000aa01', true);
select set_coaching_booking('c0000000-0000-4000-8000-0000000000e2', 'c0000000-0000-4000-8000-00000000aa01', true);
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a3');
select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-00000000aa03', true);
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1','c0000000-0000-4000-8000-00000000aa02',true)$$, 'session full');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a3');
select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-00000000aa03', false);
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a2');
select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-00000000aa02', true);
select pg_temp.check((select booked from parent_coaching_sessions() where session_id = 'c0000000-0000-4000-8000-0000000000e1') = 2, 'booked counts active only');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a3');
select pg_temp.expect_error($$select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1','c0000000-0000-4000-8000-00000000aa03',true)$$, 'session full');
-- the cancelled booking is kept as history, not deleted
reset role;
select pg_temp.check((select status from coaching_bookings where session_id = 'c0000000-0000-4000-8000-0000000000e1' and player_id = 'c0000000-0000-4000-8000-00000000aa03') = 'cancelled', 'cancel keeps row');
set local role authenticated;

-- coach edits and attendance; capacity cannot drop below bookings
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select update_coaching_session('c0000000-0000-4000-8000-0000000000e1','חלוצים',now()+interval '1 day',now()+interval '1 day 1 hour','מגרש',1)$$, 'capacity below bookings');
select update_coaching_session('c0000000-0000-4000-8000-0000000000e1', 'חלוצים מתקדמים', now() + interval '1 day 2 hour', now() + interval '1 day 3 hour', 'מגרש 2', 3);
select set_coaching_attendance('c0000000-0000-4000-8000-0000000000e1', 'c0000000-0000-4000-8000-00000000aa01', 'late');
select pg_temp.check((select count(*) from coaching_attendance('c0000000-0000-4000-8000-0000000000e1')) = 2, 'attendance lists active bookings');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select update_coaching_session('c0000000-0000-4000-8000-0000000000e1','x',now()+interval '1 day',now()+interval '1 day 1 hour','v',5)$$, 'not authorized');
select pg_temp.expect_error($$select cancel_coaching_session('c0000000-0000-4000-8000-0000000000e2','')$$, 'not authorized');
reset role;
select pg_temp.check((select count(*) from notification_outbox where kind = 'coaching_session_changed' and title not like 'אימון חדש%'
  -- families only: coach notices of family bookings (studio_booking_to_coach, also left by the race test) are not counted
  and user_id in ('c0000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-0000000000a2', 'c0000000-0000-4000-8000-0000000000a3')) = 2, 'booked families notified of change');
set local role authenticated;

-- development: family and staff visibility, author recorded
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
insert into coaching_development (business_id, player_id, kind, title, measured_value, unit) values
  ('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-00000000aa01', 'measurement', 'ספרינט 20 מ', 3.9, 's');
insert into coaching_development (business_id, player_id, kind, title, visibility) values
  ('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-00000000aa01', 'feedback', 'הערה פנימית', 'staff');
insert into coaching_home_tasks (business_id, player_id, title, due_date) values
  ('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-00000000aa01', 'קפיצות', current_date);
select pg_temp.check((select count(*) from coaching_development where recorded_by = 'c0000000-0000-4000-8000-0000000000c1') = 2, 'author recorded');
select pg_temp.expect_error($$insert into coaching_development (business_id, player_id, kind, title, recorded_by) values ('c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-00000000aa01','goal','x','c0000000-0000-4000-8000-0000000000c2')$$, 'row-level security');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_development) = 0, 'B cannot read A development');
select pg_temp.expect_error($$insert into coaching_development (business_id, player_id, kind, title) values ('c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-00000000aa01','goal','x')$$, 'row-level security');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from coaching_development) = 1, 'parent sees family records only');
insert into coaching_home_completions (task_id) select id from coaching_home_tasks limit 1;
select pg_temp.check((select completed_by from coaching_home_completions limit 1) = 'c0000000-0000-4000-8000-0000000000a1', 'completion records who');

-- nobody can delete a relationship; ending keeps the history
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$delete from coaching_player_links where player_id = 'c0000000-0000-4000-8000-00000000aa01'$$, 'permission denied');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select end_coaching_relationship('c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-00000000aa01','x')$$, 'not authorized');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select end_coaching_relationship('c0000000-0000-4000-8000-0000000000b1', 'c0000000-0000-4000-8000-00000000aa01', 'עברנו מאמן');
reset role;
select pg_temp.check((select count(*) from coaching_development where player_id = 'c0000000-0000-4000-8000-00000000aa01') = 2, 'development kept after end');
select pg_temp.check((select count(*) from coaching_home_tasks where player_id = 'c0000000-0000-4000-8000-00000000aa01') = 1, 'tasks kept after end');
select pg_temp.check((select count(*) from coaching_bookings where player_id = 'c0000000-0000-4000-8000-00000000aa01' and business_id = 'c0000000-0000-4000-8000-0000000000b1' and status = 'cancelled') = 2, 'future bookings cancelled, kept');
set local role authenticated;
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from coaching_development) = 1, 'parent still sees history');
select pg_temp.expect_error($$select set_coaching_booking('c0000000-0000-4000-8000-0000000000e2','c0000000-0000-4000-8000-00000000aa01',true)$$, 'not linked');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from coaching_development where player_id = 'c0000000-0000-4000-8000-00000000aa01') = 0, 'ended coach loses read');
select pg_temp.check((select count(*) from coaching_roster('c0000000-0000-4000-8000-0000000000b1')) = 2, 'roster drops ended');
select pg_temp.expect_error($$insert into coaching_home_tasks (business_id, player_id, title, due_date) values ('c0000000-0000-4000-8000-0000000000b1','c0000000-0000-4000-8000-00000000aa01','x',current_date)$$, 'row-level security');
-- the family can come back through a new invite; the old history is still there
insert into ids select 'inviteA4', create_coaching_invite('c0000000-0000-4000-8000-0000000000b1');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select accept_coaching_invite((select id from ids where k = 'inviteA4'), 'c0000000-0000-4000-8000-00000000aa01');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from coaching_development where player_id = 'c0000000-0000-4000-8000-00000000aa01') = 2, 'returning coach sees history');

-- cancelling a session notifies and blocks booking
select cancel_coaching_session('c0000000-0000-4000-8000-0000000000e1', 'גשם');
select pg_temp.as_user('c0000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select set_coaching_booking('c0000000-0000-4000-8000-0000000000e1','c0000000-0000-4000-8000-00000000aa01',true)$$, 'session unavailable');
select pg_temp.check(not exists (select 1 from parent_coaching_sessions() where session_id = 'c0000000-0000-4000-8000-0000000000e1'), 'cancelled session hidden');

-- deleting a business or player with history is blocked (no cascade)
reset role;
select pg_temp.expect_error($$delete from coaching_businesses where id = 'c0000000-0000-4000-8000-0000000000b1'$$, 'violates foreign key');
select pg_temp.expect_error($$delete from players where id = 'c0000000-0000-4000-8000-00000000aa01'$$, 'violates foreign key');
select pg_temp.check(not exists (
  select 1 from pg_constraint c join pg_class r on r.oid = c.conrelid
  where c.contype = 'f' and c.confdeltype = 'c' and r.relname like 'coaching%'), 'no cascade left on coaching tables');

rollback;
\echo 'private coaching tests passed'
