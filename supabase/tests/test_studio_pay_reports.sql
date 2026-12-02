-- Tests for 20261203110000_studio_pay_reports.sql (run by supabase/tests/run_all.sh).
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
  ('f8000000-0000-4000-8000-0000000000c1', 'pr-coach@test.invalid'),
  ('f8000000-0000-4000-8000-0000000000a1', 'pr-parent-a@test.invalid'),
  ('f8000000-0000-4000-8000-0000000000a2', 'pr-parent-b@test.invalid'),
  ('f8000000-0000-4000-8000-0000000000c2', 'pr-other-coach@test.invalid');
insert into coaching_businesses (id, owner_id, name) values
  ('f8000000-0000-4000-8000-0000000000b1', 'f8000000-0000-4000-8000-0000000000c1', 'דני'),
  ('f8000000-0000-4000-8000-0000000000b2', 'f8000000-0000-4000-8000-0000000000c2', 'אחר');

set local role authenticated;
-- the coach sets what they accept
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000c1');
update coaching_businesses set pay_bit_phone = '050-1234567', pay_paybox_url = 'https://payboxapp.page.link/x', pay_cash = true
  where id = 'f8000000-0000-4000-8000-0000000000b1';
select pg_temp.expect_error($$update coaching_businesses set pay_paybox_url = 'http://evil' where id = 'f8000000-0000-4000-8000-0000000000b1'$$, 'coaching_businesses_pay_check');
select pg_temp.expect_error($$update coaching_businesses set pay_bit_phone = 'abc' where id = 'f8000000-0000-4000-8000-0000000000b1'$$, 'coaching_businesses_pay_check');
select set_config('t.p1', studio_add_trainee('f8000000-0000-4000-8000-0000000000b1', 'נועם', '', 2013)::text, true);
select set_config('t.p2', studio_add_trainee('f8000000-0000-4000-8000-0000000000b1', 'יעל', '', 2014)::text, true);
reset role;
insert into player_guardians (player_id, user_id, relation) values
  (current_setting('t.p1')::uuid, 'f8000000-0000-4000-8000-0000000000a1', 'parent'),
  (current_setting('t.p2')::uuid, 'f8000000-0000-4000-8000-0000000000a2', 'parent');
set local role authenticated;

-- the family sees the options
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a1');
select pg_temp.check(jsonb_array_length(studio_family_pay_options(current_setting('t.p1')::uuid)) = 1, 'one coach');
select pg_temp.check(studio_family_pay_options(current_setting('t.p1')::uuid) -> 0 ->> 'bit_phone' = '050-1234567', 'bit phone shown');
select pg_temp.check(studio_family_pay_options(current_setting('t.p2')::uuid) = '[]'::jsonb, 'not my child: nothing');
-- no direct table access
select pg_temp.expect_error($$select * from coaching_pay_reports$$, 'permission denied');

-- reports
select set_config('t.r1', studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 150, 'bit', 'אוקטובר')::text, true);
select set_config('t.r2', studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 100, 'cash')::text, true);
select set_config('t.r3', studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 80, 'paybox')::text, true);
select pg_temp.check(jsonb_array_length(studio_family_pay_options(current_setting('t.p1')::uuid) -> 0 -> 'pending') = 3, 'three pending');
select pg_temp.expect_error($$select studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p2')::uuid, 50, 'cash')$$, 'not authorized');
select pg_temp.expect_error($$select studio_report_payment('f8000000-0000-4000-8000-0000000000b2', current_setting('t.p1')::uuid, 50, 'cash')$$, 'not authorized');
select pg_temp.expect_error($$select studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 0, 'cash')$$, 'bad amount');
select pg_temp.expect_error($$select studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 50, 'card')$$, 'bad method');
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'f8000000-0000-4000-8000-0000000000c1' and kind = 'payment') = 3, 'coach notified for each report');
select pg_temp.check((select body from notification_outbox where ref_id = current_setting('t.r1')::uuid) like '%₪150 בביט%', 'notice text');
set local role authenticated;

-- too many pending
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a1');
select studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 10, 'cash');
select set_config('t.r5', studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 10, 'cash')::text, true);
select pg_temp.expect_error($$select studio_report_payment('f8000000-0000-4000-8000-0000000000b1', current_setting('t.p1')::uuid, 10, 'cash')$$, 'too many pending');
-- withdraw: mine only
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a2');
select pg_temp.expect_error($$select studio_withdraw_payment(current_setting('t.r5')::uuid)$$, 'not authorized');
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a1');
select studio_withdraw_payment(current_setting('t.r5')::uuid);
reset role;
select pg_temp.check(not exists (select 1 from notification_outbox where ref_id = current_setting('t.r5')::uuid), 'withdrawn: coach notice removed');
set local role authenticated;

-- the coach's list; other coaches see nothing and cannot decide
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000c2');
select pg_temp.check(studio_pay_reports('f8000000-0000-4000-8000-0000000000b1') = '[]'::jsonb, 'other coach: nothing');
select pg_temp.expect_error($$select studio_decide_payment(current_setting('t.r1')::uuid, true)$$, 'not authorized');
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_decide_payment(current_setting('t.r1')::uuid, true)$$, 'not authorized');
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000c1');
select pg_temp.check(jsonb_array_length(studio_pay_reports('f8000000-0000-4000-8000-0000000000b1')) = 4, 'four pending for the coach');

-- confirm: writes the ledger and tells the family; a corrected amount is kept
select studio_decide_payment(current_setting('t.r1')::uuid, true, 140);
select pg_temp.check((select count(*) from coaching_ledger where business_id = 'f8000000-0000-4000-8000-0000000000b1'
  and kind = 'income' and amount = 140 and method = 'bit' and player_id = current_setting('t.p1')::uuid) = 1, 'ledger row written');
select pg_temp.expect_error($$select studio_decide_payment(current_setting('t.r1')::uuid, true)$$, 'already decided');
-- reject: no ledger row
select studio_decide_payment(current_setting('t.r2')::uuid, false);
select pg_temp.check((select count(*) from coaching_ledger where business_id = 'f8000000-0000-4000-8000-0000000000b1') = 1, 'reject writes nothing');
select pg_temp.as_user('f8000000-0000-4000-8000-0000000000a1');
select pg_temp.expect_error($$select studio_withdraw_payment(current_setting('t.r1')::uuid)$$, 'already decided');
reset role;
select pg_temp.check((select count(*) from notification_outbox where user_id = 'f8000000-0000-4000-8000-0000000000a1' and kind = 'payment') = 2, 'family told about both decisions');
select pg_temp.check((select status from coaching_pay_reports where id = current_setting('t.r1')::uuid) = 'confirmed'
  and (select amount from coaching_pay_reports where id = current_setting('t.r1')::uuid) = 140, 'report confirmed with the received amount');
select pg_temp.check(not exists (select 1 from pg_constraint c join pg_class r on r.oid = c.conrelid
  where c.contype = 'f' and c.confdeltype = 'c' and r.relname = 'coaching_pay_reports'), 'no cascade');
rollback;
