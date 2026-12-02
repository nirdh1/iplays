-- Tests for 20261202100000_studio_coach_manage.sql (run by supabase/tests/run_all.sh).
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

-- c1 coach (business b1), c2 another coach, a1 parent who claims, a2 stranger
insert into auth.users (id, email) values
  ('f2000000-0000-4000-8000-0000000000c1', 'mg-coach@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000c2', 'mg-coach2@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000a1', 'mg-parent@test.invalid'),
  ('f2000000-0000-4000-8000-0000000000a2', 'mg-stranger@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f2000000-0000-4000-8000-0000000000b1', 'f2000000-0000-4000-8000-0000000000c1', 'דני'),
  ('f2000000-0000-4000-8000-0000000000b2', 'f2000000-0000-4000-8000-0000000000c2', 'רון');

set local role authenticated;
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c1');
-- 1. settings
update coaching_businesses set phone = '050-1234567', default_price = 150, default_venue = 'הדר יוסף', default_minutes = 75, bio = 'מאמן'
 where id = 'f2000000-0000-4000-8000-0000000000b1';
select pg_temp.check((select default_price from coaching_businesses where id = 'f2000000-0000-4000-8000-0000000000b1') = 150, 'settings saved');
select pg_temp.expect_error($$update coaching_businesses set owner_id = 'f2000000-0000-4000-8000-0000000000c2' where id = 'f2000000-0000-4000-8000-0000000000b1'$$, 'permission denied');
select pg_temp.expect_error($$update coaching_businesses set default_minutes = 5 where id = 'f2000000-0000-4000-8000-0000000000b1'$$, 'coaching_businesses_manage_check');

-- 4. add a trainee by name
select set_config('t.p1', studio_add_trainee('f2000000-0000-4000-8000-0000000000b1', 'נועם', 'לוי', 2014)::text, true);
select pg_temp.check((select count(*) from studio_roster('f2000000-0000-4000-8000-0000000000b1')) = 1, 'trainee on roster');
select pg_temp.expect_error($$select studio_add_trainee('f2000000-0000-4000-8000-0000000000b2', 'x', '', null)$$, 'not authorized');

-- 3. private details
insert into coaching_trainee_details (business_id, player_id, contact_name, contact_phone, price, notes)
values ('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 'אמא', '052-0000000', 120, 'רגל שמאל');
update coaching_trainee_details set price = 130 where player_id = current_setting('t.p1')::uuid;
select pg_temp.check((select price from coaching_trainee_details where player_id = current_setting('t.p1')::uuid) = 130, 'details updated');

-- 2. session with price, then edit it
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity, price) values
  ('f2000000-0000-4000-8000-0000000000d1', 'f2000000-0000-4000-8000-0000000000b1', 'חלוצים', now() + interval '2 days', now() + interval '2 days 1 hour', 'הדר יוסף', 8, 100);
select studio_update_session('f2000000-0000-4000-8000-0000000000d1', 'חלוצים מתקדמים', now() + interval '3 days', now() + interval '3 days 1 hour', 'ירקון', 10, 120);
select pg_temp.check((select price = 120 and venue = 'ירקון' and capacity = 10 from coaching_sessions where id = 'f2000000-0000-4000-8000-0000000000d1'), 'session edited');
select pg_temp.expect_error($$select studio_update_session('f2000000-0000-4000-8000-0000000000d1', 'x', now() + interval '3 days', now() + interval '3 days 1 hour', 'y', 10, -5)$$, 'bad price');

-- 5. ledger correction
insert into coaching_ledger (id, business_id, kind, category, amount, note) values
  ('f2000000-0000-4000-8000-0000000000e1', 'f2000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 100, '');
update coaching_ledger set amount = 150, note = 'תיקון' where id = 'f2000000-0000-4000-8000-0000000000e1';
select pg_temp.check((select amount from coaching_ledger where id = 'f2000000-0000-4000-8000-0000000000e1') = 150, 'ledger corrected');

-- personal link
select pg_temp.check(not studio_trainee_has_family('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid), 'no family yet');
select set_config('t.tok', studio_trainee_invite('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid)::text, true);

-- another coach sees nothing and changes nothing
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_trainee_details) = 0, 'other coach: no details');
update coaching_ledger set amount = 1 where id = 'f2000000-0000-4000-8000-0000000000e1';
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select amount from coaching_ledger where id = 'f2000000-0000-4000-8000-0000000000e1') = 150, 'other coach could not change ledger');
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c2');
select pg_temp.expect_error($$select studio_update_session('f2000000-0000-4000-8000-0000000000d1', 'x', now() + interval '3 days', now() + interval '3 days 1 hour', 'y', 10, 1)$$, 'not authorized');
select pg_temp.expect_error($$select studio_trainee_invite('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid)$$, 'not authorized');

-- the parent claims the child; a personal link can't link another child
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000a1');
select pg_temp.check((studio_invite_trainee(current_setting('t.tok')::uuid)->>'first_name') = 'נועם', 'link shows the child');
select pg_temp.check(studio_claim_trainee(current_setting('t.tok')::uuid, false) = current_setting('t.p1')::uuid, 'claimed');
select pg_temp.check((select count(*) from studio_children()) = 1, 'parent sees the child');
select pg_temp.check((select count(*) from coaching_trainee_details) = 0, 'parent never sees the coach card');
-- used up
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_invite_trainee(current_setting('t.tok')::uuid) is null, 'used link shows nothing');
select pg_temp.expect_error($$select studio_claim_trainee(current_setting('t.tok')::uuid, false)$$, 'invalid invite');
-- a fresh link for a child who already has a parent is refused
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_trainee_invite('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid)$$, 'already has a family');
select pg_temp.check(studio_trainee_has_family('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid), 'family now');
select pg_temp.as_user('f2000000-0000-4000-8000-0000000000c2');
select pg_temp.check(studio_trainee_has_family('f2000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid) is null, 'other coach gets nothing');

rollback;
