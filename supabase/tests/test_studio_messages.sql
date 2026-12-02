-- Tests for 20261202220000_studio_messages.sql (run by supabase/tests/run_all.sh).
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
  ('f7000000-0000-4000-8000-0000000000c1', 'ms-coach@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a1', 'ms-parent-a@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a2', 'ms-parent-b@test.invalid'),
  ('f7000000-0000-4000-8000-0000000000a3', 'ms-stranger@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f7000000-0000-4000-8000-0000000000b1', 'f7000000-0000-4000-8000-0000000000c1', 'דני');
insert into coaching_businesses (id, owner_id, name, remind_hours) values
  ('f7000000-0000-4000-8000-0000000000b2', 'f7000000-0000-4000-8000-0000000000a3', 'אחר', 0);

set local role authenticated;
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select set_config('t.p1', studio_add_trainee('f7000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('f7000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values
  ('f7000000-0000-4000-8000-000000000051', 'f7000000-0000-4000-8000-0000000000b1', 'קבוצה', now() + interval '5 hours', now() + interval '6 hours', 'מגרש', 6),
  ('f7000000-0000-4000-8000-000000000052', 'f7000000-0000-4000-8000-0000000000b1', 'רחוק', now() + interval '3 days', now() + interval '3 days 1 hour', 'מגרש', 6);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'f7000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'f7000000-0000-4000-8000-0000000000a2', 'parent');
insert into coaching_groups (id, business_id, name) values ('f7000000-0000-4000-8000-0000000000e1', 'f7000000-0000-4000-8000-0000000000b1', 'חלוצים');
insert into coaching_group_members (group_id, business_id, player_id) values
  ('f7000000-0000-4000-8000-0000000000e1', 'f7000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid);
set local role authenticated;

-- reminders: only sessions inside the window, once
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('f7000000-0000-4000-8000-000000000051', current_setting('t.p1')::uuid, true);
select set_coaching_booking('f7000000-0000-4000-8000-000000000052', current_setting('t.p1')::uuid, true);
select pg_temp.check(studio_my_reminders() = 1, 'one reminder due');
select pg_temp.check(studio_my_reminders() = 0, 'never twice');
select pg_temp.check((select title from notification_outbox where kind = 'coaching_reminder' and ref_id = 'f7000000-0000-4000-8000-000000000051') = 'תזכורת: קבוצה', 'reminder text');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_my_reminders() = 0, 'not booked: nothing');
reset role;
update coaching_businesses set remind_hours = 0 where id = 'f7000000-0000-4000-8000-0000000000b1';
delete from notification_outbox where kind = 'coaching_reminder' and ref_id = 'f7000000-0000-4000-8000-000000000051';
select pg_temp.check(studio_queue_all_reminders() = 0, 'off: no reminders');
select pg_temp.expect_error($$update coaching_businesses set remind_hours = 96 where id = 'f7000000-0000-4000-8000-0000000000b1'$$, 'remind_hours_check');
update coaching_businesses set remind_hours = 72 where id = 'f7000000-0000-4000-8000-0000000000b1';
select pg_temp.check(studio_queue_all_reminders() = 2, 'scheduler: both sessions inside 72 hours');
set local role authenticated;

-- messages: the coach only
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a3');
select pg_temp.expect_error($$select studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'all', null, 'שלום')$$, 'not authorized');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select pg_temp.expect_error($$select studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'all', null, '   ')$$, 'bad message');
select pg_temp.check((studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'all', null, 'אין אימון בחג')->>'families')::int = 2, 'all: two families');
select pg_temp.check((studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'group', 'f7000000-0000-4000-8000-0000000000e1', 'קבוצה בלבד')->>'players')::int = 1, 'group: one');
select pg_temp.check((studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'player', current_setting('t.p1')::uuid, 'רק לנועם')->>'players')::int = 1, 'player: one');
select pg_temp.check((studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'session', 'f7000000-0000-4000-8000-000000000051', 'להביא מים', 'reminder')->>'players')::int = 1, 'session: booked only');
select pg_temp.expect_error($$select studio_send_message('f7000000-0000-4000-8000-0000000000b1', 'session', 'f7000000-0000-4000-8000-000000000051', 'שוב', 'reminder')$$, 'reminder sent');
select pg_temp.expect_error($$select studio_send_message('f7000000-0000-4000-8000-0000000000b2', 'all', null, 'x')$$, 'not authorized');
select pg_temp.check(jsonb_array_length(studio_messages('f7000000-0000-4000-8000-0000000000b1')) = 4, 'coach sees four');

-- families see only what was sent to their child
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.check(jsonb_array_length(studio_family_messages()) = 3, 'parent A: all, player, session');
select pg_temp.check(exists (select 1 from jsonb_array_elements(studio_family_messages()) e where e->>'first_names' = 'נועם' and e->>'kind' = 'reminder' and e->>'business_name' = 'דני'), 'names and kind');
select pg_temp.check(jsonb_array_length(studio_messages('f7000000-0000-4000-8000-0000000000b1')) = 0, 'parent cannot read the coach list');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a2');
select pg_temp.check(jsonb_array_length(studio_family_messages()) = 2, 'parent B: all, group');
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a3');
select pg_temp.check(studio_family_messages() = '[]'::jsonb, 'stranger sees nothing');
select pg_temp.expect_error($$select * from coaching_messages$$, 'permission denied');

-- delete
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_delete_message((studio_family_messages()->0->>'id')::uuid)$$, 'not authorized');
select set_config('t.m', studio_family_messages()->0->>'id', true);
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000c1');
select studio_delete_message(current_setting('t.m')::uuid);
select pg_temp.as_user('f7000000-0000-4000-8000-0000000000a1');
select pg_temp.check(jsonb_array_length(studio_family_messages()) = 2, 'deleted');
reset role;
select pg_temp.check((select count(*) from notification_outbox where kind = 'coaching_message' and user_id = 'f7000000-0000-4000-8000-0000000000a1') = 3, 'parent A notified three times');
select pg_temp.check((select count(*) from notification_outbox where kind = 'coaching_message' and user_id = 'f7000000-0000-4000-8000-0000000000c1') = 0, 'coach not notified');
rollback;
