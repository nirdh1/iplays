-- Test for 20261223100000_security_finance_lookups.sql: a stranger cannot read a club
-- charge by id; the child's parent and club finance staff still can; anon is refused.
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values
  ('5ec00000-0000-4000-8000-0000000001f1', 'stranger@sec.invalid'),
  ('5ec00000-0000-4000-8000-0000000001a1', 'parent@sec.invalid'),
  ('5ec00000-0000-4000-8000-0000000001c1', 'owner@sec.invalid');
insert into clubs (id, name, created_by) values ('5ec00000-0000-4000-8000-0000000001cb', 'Sec Club', '5ec00000-0000-4000-8000-0000000001c1');
insert into club_staff (club_id, user_id, role) values ('5ec00000-0000-4000-8000-0000000001cb', '5ec00000-0000-4000-8000-0000000001c1', 'owner');
insert into players (id, first_name, last_name, birth_year) values ('5ec00000-0000-4000-8000-0000000001b1', 'Kid', 'Sec', 2014);
insert into player_guardians (player_id, user_id, relation) values
  ('5ec00000-0000-4000-8000-0000000001b1', '5ec00000-0000-4000-8000-0000000001a1', 'parent');
insert into club_charges (id, club_id, player_id, title, amount, due_on) values
  ('5ec00000-0000-4000-8000-0000000001d1', '5ec00000-0000-4000-8000-0000000001cb', '5ec00000-0000-4000-8000-0000000001b1', 'Fee', 100, current_date);

set local role authenticated;
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000001f1', true);
select (public.charge_row('5ec00000-0000-4000-8000-0000000001d1')).id is null as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000001a1', true);
select (public.charge_row('5ec00000-0000-4000-8000-0000000001d1')).id is not null as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000001c1', true);
select (public.charge_row('5ec00000-0000-4000-8000-0000000001d1')).id is not null as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
reset role;

select not has_function_privilege('anon', 'public.charge_row(uuid)', 'execute')
   and not has_function_privilege('anon', 'public.activity_club(uuid)', 'execute')
   and not has_function_privilege('anon', 'public.collection_team(uuid)', 'execute')
   and not has_function_privilege('anon', 'public.team_has_fund_manager(uuid)', 'execute') as ok \gset
select 1 / (case when :'ok'::boolean then 1 else 0 end);
rollback;
