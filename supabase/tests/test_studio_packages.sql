-- Tests for 20261202140000_studio_packages.sql (run by supabase/tests/run_all.sh).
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
create or replace function pg_temp.acct() returns jsonb language sql as $$
  select studio_trainee_account('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid)->'account'
$$;
grant execute on function pg_temp.as_user(uuid), pg_temp.check(boolean, text), pg_temp.expect_error(text, text), pg_temp.acct() to authenticated;

insert into auth.users (id, email) values
  ('f4000000-0000-4000-8000-0000000000c1', 'pk-coach@test.invalid'),
  ('f4000000-0000-4000-8000-0000000000a1', 'pk-parent@test.invalid'),
  ('f4000000-0000-4000-8000-0000000000a2', 'pk-other@test.invalid');
insert into coaching_businesses (id, owner_id, name, default_price) values
  ('f4000000-0000-4000-8000-0000000000b1', 'f4000000-0000-4000-8000-0000000000c1', 'דני', 150);

set local role authenticated;
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000c1');
select set_config('t.p', studio_add_trainee('f4000000-0000-4000-8000-0000000000b1', 'נועם', 'לוי', 2013)::text, true);
-- four sessions in the coming days, one with its own price
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity, price)
select ('f4000000-0000-4000-8000-00000000005' || i)::uuid, 'f4000000-0000-4000-8000-0000000000b1', 'אימון ' || i,
  now() + (i || ' days')::interval, now() + (i || ' days')::interval + interval '1 hour', 'מגרש', 5,
  case when i = 4 then 200 end
from generate_series(1, 4) i;
reset role;
insert into player_guardians (player_id, user_id, relation) values (current_setting('t.p')::uuid, 'f4000000-0000-4000-8000-0000000000a1', 'parent');
set local role authenticated;

-- the parent books all four
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000a1');
select set_coaching_booking(('f4000000-0000-4000-8000-00000000005' || i)::uuid, current_setting('t.p')::uuid, true) from generate_series(1, 4) i;
select pg_temp.check(studio_family_account(current_setting('t.p')::uuid) = '[]'::jsonb, 'family: nothing yet');
select pg_temp.expect_error($$select studio_add_package('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 2, 280, null, null, '')$$, 'not authorized');

select pg_temp.as_user('f4000000-0000-4000-8000-0000000000c1');
-- session 1 attended before any card: charged at the business default
select set_coaching_attendance('f4000000-0000-4000-8000-000000000051', current_setting('t.p')::uuid, 'present');
select pg_temp.check((pg_temp.acct()->>'uncovered')::int = 1 and (pg_temp.acct()->>'balance')::numeric = 150, 'loose session at default price');
-- agreed price beats the default
insert into coaching_trainee_details (business_id, player_id, price) values ('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 120);
select pg_temp.check((pg_temp.acct()->>'balance')::numeric = 120, 'agreed price');

-- a 2-session card from today takes session 1 retroactively
select set_config('t.k', studio_add_package('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 2, 220, current_date, null, 'חנוכה')::text, true);
select pg_temp.check((pg_temp.acct()->>'uncovered')::int = 0 and (pg_temp.acct()->>'sessions_left')::int = 1
  and (pg_temp.acct()->>'balance')::numeric = 220, 'card took session 1');
-- session 2 present -> punched; late counts too; absent removes it
select set_coaching_attendance('f4000000-0000-4000-8000-000000000052', current_setting('t.p')::uuid, 'late');
select pg_temp.check((pg_temp.acct()->>'sessions_left')::int = 0 and (pg_temp.acct()->>'cards_open')::int = 0, 'card used up');
select set_coaching_attendance('f4000000-0000-4000-8000-000000000052', current_setting('t.p')::uuid, 'absent');
select pg_temp.check((pg_temp.acct()->>'sessions_left')::int = 1, 'absent gives the punch back');
select set_coaching_attendance('f4000000-0000-4000-8000-000000000052', current_setting('t.p')::uuid, 'present');
-- card full: session 4 (own price 200) is a loose session
select set_coaching_attendance('f4000000-0000-4000-8000-000000000054', current_setting('t.p')::uuid, 'present');
select pg_temp.check((pg_temp.acct()->>'uncovered')::int = 1 and (pg_temp.acct()->>'balance')::numeric = 420, 'session price on loose session');
select pg_temp.expect_error($$select studio_package_adjust(current_setting('t.k')::uuid, true)$$, 'card full');

-- payments: cash and bit
insert into coaching_ledger (business_id, kind, category, amount, player_id, method) values
  ('f4000000-0000-4000-8000-0000000000b1', 'income', 'package', 220, current_setting('t.p')::uuid, 'cash'),
  ('f4000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 100, current_setting('t.p')::uuid, 'bit');
select pg_temp.check((pg_temp.acct()->>'balance')::numeric = 100 and (pg_temp.acct()->>'paid')::numeric = 320, 'payments counted');
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount, method) values ('f4000000-0000-4000-8000-0000000000b1', 'expense', 'venue', 10, 'cash')$$, 'coaching_ledger_method_check');
select pg_temp.expect_error($$insert into coaching_ledger (business_id, kind, category, amount, method) values ('f4000000-0000-4000-8000-0000000000b1', 'income', 'lesson', 10, 'gold')$$, 'coaching_ledger_method_check');
update coaching_ledger set method = 'transfer' where method = 'bit';
select pg_temp.check(exists (select 1 from coaching_ledger where method = 'transfer'), 'method can be corrected');

-- second card, manual punch and undo
select set_config('t.k2', studio_add_package('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 5, 500, current_date, current_date + 60, '')::text, true);
select pg_temp.check((pg_temp.acct()->>'uncovered')::int = 0 and (pg_temp.acct()->>'sessions_left')::int = 4, 'new card took loose session 4');
select studio_package_adjust(current_setting('t.k2')::uuid, true);
select pg_temp.check((pg_temp.acct()->>'sessions_left')::int = 3, 'manual punch');
select studio_package_adjust(current_setting('t.k2')::uuid, false);
select pg_temp.check((pg_temp.acct()->>'sessions_left')::int = 4, 'undo manual punch');
select pg_temp.expect_error($$select studio_package_adjust(current_setting('t.k2')::uuid, false)$$, 'no manual punch');
-- the list
select pg_temp.check((select balance from studio_accounts('f4000000-0000-4000-8000-0000000000b1')) = 400, 'accounts list');
select pg_temp.check(jsonb_array_length(studio_trainee_account('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid)->'cards') = 2, 'two cards');

-- the family sees sessions left and balance; another user sees nothing
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000a1');
select pg_temp.check((studio_family_account(current_setting('t.p')::uuid)->0->>'sessions_left')::int = 4
  and (studio_family_account(current_setting('t.p')::uuid)->0->>'card_total')::int = 5
  and (studio_family_account(current_setting('t.p')::uuid)->0->>'balance')::numeric = 400, 'family view');
select pg_temp.check(studio_trainee_account('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid) is null, 'parent cannot read coach view');
select pg_temp.check(not exists (select 1 from studio_accounts('f4000000-0000-4000-8000-0000000000b1')), 'parent cannot list accounts');
select pg_temp.expect_error($$select * from coaching_packages$$, 'permission denied');
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000a2');
select pg_temp.check(studio_family_account(current_setting('t.p')::uuid) = '[]'::jsonb, 'stranger sees nothing');
select pg_temp.expect_error($$select studio_close_package(current_setting('t.k2')::uuid)$$, 'not authorized');

-- close: a used card is closed, an empty one is removed
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000c1');
select set_config('t.k3', studio_add_package('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid, 3, 300, current_date + 30, null, '')::text, true);
select studio_close_package(current_setting('t.k3')::uuid);
select pg_temp.check(jsonb_array_length(studio_trainee_account('f4000000-0000-4000-8000-0000000000b1', current_setting('t.p')::uuid)->'cards') = 2, 'empty card removed');
select studio_close_package(current_setting('t.k2')::uuid);
select pg_temp.check((pg_temp.acct()->>'cards_open')::int = 0 and (pg_temp.acct()->>'sessions_left')::int = 0, 'closed card');
-- a cancelled booking loses its punch
select pg_temp.as_user('f4000000-0000-4000-8000-0000000000a1');
select set_coaching_booking('f4000000-0000-4000-8000-000000000053', current_setting('t.p')::uuid, false);
reset role;
update coaching_bookings set status = 'cancelled', cancelled_at = now() where session_id = 'f4000000-0000-4000-8000-000000000051';
select pg_temp.check(not exists (select 1 from coaching_package_uses where session_id = 'f4000000-0000-4000-8000-000000000051'), 'cancel removes punch');
rollback;
