-- Tests for 20261209130000_coach_new_trainee_notify.sql (run by supabase/tests/run_all.sh).
\set ON_ERROR_STOP on
begin;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if; end $$;
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000005c0', 'nt-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000005c1', 'nt-player@test.invalid');
insert into coaching_businesses (id, owner_id, name) values ('fe000000-0000-4000-8000-0000000005b0', 'fe000000-0000-4000-8000-0000000005c0', 'עסק בדיקה');
insert into players (id, first_name, last_name) values
  ('fe000000-0000-4000-8000-0000000005d1', 'דני', 'ד'), ('fe000000-0000-4000-8000-0000000005d2', 'רון', 'ר');
insert into player_guardians (player_id, user_id, relation) values ('fe000000-0000-4000-8000-0000000005d1', 'fe000000-0000-4000-8000-0000000005c1', 'self');

-- a player joins through the coach's link: the coach is notified, the player is not
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000005c1', true);
insert into coaching_player_links (business_id, player_id, approved_by) values ('fe000000-0000-4000-8000-0000000005b0', 'fe000000-0000-4000-8000-0000000005d1', 'fe000000-0000-4000-8000-0000000005c1');
select pg_temp.check((select count(*) from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000005c0'
  and ref_id = 'fe000000-0000-4000-8000-0000000005d1' and title like 'דני הצטרף%' and url = '#studio/coach/trainees/fe000000-0000-4000-8000-0000000005d1') = 1, 'coach notified once');
select pg_temp.check(not exists (select 1 from notification_outbox where user_id = 'fe000000-0000-4000-8000-0000000005c1'
  and ref_id = 'fe000000-0000-4000-8000-0000000005d1'), 'joiner not notified');

-- the coach adding a trainee himself is not notified
select set_config('request.jwt.claim.sub', 'fe000000-0000-4000-8000-0000000005c0', true);
insert into coaching_player_links (business_id, player_id, approved_by) values ('fe000000-0000-4000-8000-0000000005b0', 'fe000000-0000-4000-8000-0000000005d2', 'fe000000-0000-4000-8000-0000000005c0');
select pg_temp.check(not exists (select 1 from notification_outbox where ref_id = 'fe000000-0000-4000-8000-0000000005d2'), 'coach own add: no notification');

select pg_temp.check(not has_function_privilege('authenticated', 'public.studio_new_trainee_to_coach_trg()', 'execute'), 'no execute for authenticated');
select pg_temp.check(not has_function_privilege('anon', 'public.studio_new_trainee_to_coach_trg()', 'execute'), 'no execute for anon');
rollback;
