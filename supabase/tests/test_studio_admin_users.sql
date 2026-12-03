-- Tests for 20261203210000_studio_admin_users.sql (run by supabase/tests/run_all.sh).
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
-- ad = platform admin, co = coach who owns a business, pa = parent of p1 who is also staff at co's business
insert into auth.users (id, email) values
  ('fe000000-0000-4000-8000-0000000000ad', 'au-admin@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000c0', 'au-coach@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a1', 'au-parent@test.invalid'),
  ('fe000000-0000-4000-8000-0000000000a2', 'au-mom@test.invalid');
insert into platform_admins (user_id) values ('fe000000-0000-4000-8000-0000000000ad');
update profiles set full_name = 'דנה הורה' where id = 'fe000000-0000-4000-8000-0000000000a1';
insert into players (id, first_name, last_name, birth_year) values ('fe000000-0000-4000-8000-000000000001', 'עומר', 'ל', 2014);
insert into player_guardians (player_id, user_id, relation, kinship, can_pay) values
  ('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a1', 'parent', 'אבא', true),
  ('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a2', 'parent', 'אמא', true);
insert into coaching_businesses (id, owner_id, name) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000c0', 'אימוני עמית');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000c0');
insert into coaching_staff (business_id, user_id) values ('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1');

set local role authenticated;

-- not an admin: nothing
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000c0');
select pg_temp.expect_error($$select public.studio_admin_find_users('')$$, 'not authorized');
select pg_temp.expect_error($$select public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1')$$, 'not authorized');
select pg_temp.expect_error($$select public.studio_admin_unlink_family('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a1', 'test')$$, 'not authorized');
select pg_temp.expect_error($$select public.studio_admin_end_staff('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'test')$$, 'not authorized');

-- admin: search by email part, by name
select pg_temp.as_user('fe000000-0000-4000-8000-0000000000ad');
select pg_temp.check(jsonb_array_length(public.studio_admin_find_users('au-')) = 4, 'search by email');
select pg_temp.check((public.studio_admin_find_users('דנה') -> 0 ->> 'email') = 'au-parent@test.invalid', 'search by name');
select pg_temp.check((public.studio_admin_find_users('au-parent') -> 0 ->> 'is_staff')::boolean
                 and (public.studio_admin_find_users('au-parent') -> 0 ->> 'kids')::int = 1, 'roles in the list');
select pg_temp.check((public.studio_admin_find_users('au-coach') -> 0 ->> 'is_coach')::boolean, 'coach flag');

-- the user card: business, staff place, family link
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000c0') -> 'businesses' -> 0 ->> 'trainees')::int = 1, 'business trainees');
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'staff' -> 0 ->> 'business') = 'אימוני עמית', 'staff place');
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'family' -> 0 ->> 'other_parents')::int = 1, 'other parent counted');
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'family' -> 0 -> 'coaches' ->> 0) = 'אימוני עמית', 'child coaches');

-- a reason is required
select pg_temp.expect_error($$select public.studio_admin_unlink_family('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a1', '')$$, 'reason required');

-- separate the parent from the staff role: end the staff place, keep the child
select public.studio_admin_end_staff('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'ביקש להפריד');
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'staff' -> 0 ->> 'status') = 'removed', 'staff removed');
select pg_temp.check(jsonb_array_length(public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'family') = 1, 'child kept');
select pg_temp.expect_error($$select public.studio_admin_end_staff('fe000000-0000-4000-8000-0000000000b1', 'fe000000-0000-4000-8000-0000000000a1', 'again')$$, 'staff member not found');
-- undo it from the log
select public.studio_admin_restore_staff(((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'log' -> 0 ->> 'id'))::bigint);
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'staff' -> 0 ->> 'status') = 'active', 'staff restored');
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'log' -> 1 ->> 'undone')::boolean, 'log shows undone');
select pg_temp.expect_error(format('select public.studio_admin_restore_staff(%s)', public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'log' -> 1 ->> 'id'), 'already undone');

-- unlink the family link: the row is kept in the log and comes back the same
select public.studio_admin_unlink_family('fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-0000000000a1', 'חשבון כפול');
select pg_temp.check(jsonb_array_length(public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'family') = 0, 'link removed');
select pg_temp.check(exists (select 1 from players where id = 'fe000000-0000-4000-8000-000000000001'), 'player kept');
select public.studio_admin_restore_family(((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'log' -> 0 ->> 'id'))::bigint);
select pg_temp.check((public.studio_admin_user('fe000000-0000-4000-8000-0000000000a1') -> 'family' -> 0 ->> 'kinship') = 'אבא', 'link restored with kinship');
reset role;
select pg_temp.check((select can_pay from player_guardians where player_id = 'fe000000-0000-4000-8000-000000000001' and user_id = 'fe000000-0000-4000-8000-0000000000a1'), 'permissions restored');
select pg_temp.check((select count(*) from audit_log where entity_id = 'fe000000-0000-4000-8000-0000000000a1' and action like 'studio.admin_%') = 4, 'four audit rows');

rollback;
