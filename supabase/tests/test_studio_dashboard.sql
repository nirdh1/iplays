-- Tests for 20261130210000_studio_dashboard.sql (run by supabase/tests/run_all.sh).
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
  ('e0000000-0000-4000-8000-0000000000c1', 'dash-coach@test.invalid'),
  ('e0000000-0000-4000-8000-0000000000c2', 'dash-other-coach@test.invalid'),
  ('e0000000-0000-4000-8000-0000000000a1', 'dash-parent@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('e0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000c1', 'Dash'),
  ('e0000000-0000-4000-8000-0000000000b2', 'e0000000-0000-4000-8000-0000000000c2', 'Other');
insert into players (id, first_name, last_name, birth_year) values
  ('e0000000-0000-4000-8000-000000000001', 'A', 'B', 2014),
  ('e0000000-0000-4000-8000-000000000002', 'C', 'D', 2014);
insert into player_guardians (player_id, user_id, relation) values ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000a1', 'parent');
insert into coaching_player_links (business_id, player_id, approved_by)
values ('e0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000c1');
insert into coaching_development (id, business_id, player_id, kind, title, recorded_by)
values ('e0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001', 'goal', '20 נגיעות', 'e0000000-0000-4000-8000-0000000000c1');

set local role authenticated;

-- coach records income and expenses
select pg_temp.as_user('e0000000-0000-4000-8000-0000000000c1');
insert into coaching_ledger (business_id, kind, category, amount, player_id)
values ('e0000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 150, 'e0000000-0000-4000-8000-000000000001');
insert into coaching_ledger (business_id, kind, category, amount) values
  ('e0000000-0000-4000-8000-0000000000b1', 'expense', 'venue', 300),
  ('e0000000-0000-4000-8000-0000000000b1', 'expense', 'equipment', 80);
select pg_temp.check((select sum(amount) from coaching_ledger where kind = 'expense') = 380, 'coach sees expenses');
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount) values ('e0000000-0000-4000-8000-0000000000b1', 'income', 'venue', 10)$$, 'violates check');
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount) values ('e0000000-0000-4000-8000-0000000000b1', 'income', 'lesson', -5)$$, 'violates check');
-- a player that is not linked to this business
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount, player_id) values ('e0000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 10, 'e0000000-0000-4000-8000-000000000002')$$, 'row-level security');
-- another business is off limits
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount) values ('e0000000-0000-4000-8000-0000000000b2', 'expense', 'venue', 10)$$, 'row-level security');
select studio_set_goal_achieved('e0000000-0000-4000-8000-0000000000d1', true);

-- the other coach and the parent see no ledger rows and cannot mark goals
select pg_temp.as_user('e0000000-0000-4000-8000-0000000000c2');
select pg_temp.check((select count(*) from coaching_ledger) = 0, 'other coach sees nothing');
delete from coaching_ledger;
select pg_temp.expect_error($$select studio_set_goal_achieved('e0000000-0000-4000-8000-0000000000d1', false)$$, 'not authorized');
select pg_temp.as_user('e0000000-0000-4000-8000-0000000000a1');
select pg_temp.check((select count(*) from coaching_ledger) = 0, 'parent sees no ledger');
select pg_temp.expect_error($$select studio_set_goal_achieved('e0000000-0000-4000-8000-0000000000d1', false)$$, 'not authorized');
-- the parent sees the achieved goal
select pg_temp.check((select achieved_at is not null from coaching_development where id = 'e0000000-0000-4000-8000-0000000000d1'), 'parent sees goal achieved');

-- the owner can remove a wrong entry; the other coach's delete above removed nothing
select pg_temp.as_user('e0000000-0000-4000-8000-0000000000c1');
select pg_temp.check((select count(*) from coaching_ledger) = 3, 'other coach could not delete');
delete from coaching_ledger where category = 'equipment';
select pg_temp.check((select count(*) from coaching_ledger) = 2, 'owner deletes own entry');
reset role;
rollback;
