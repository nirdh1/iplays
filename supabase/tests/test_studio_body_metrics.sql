-- Tests for 20261203140000_studio_body_metrics.sql (run by supabase/tests/run_all.sh).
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
-- d1 = the player themselves (self), a1 = parent, f1 = family follower,
-- c1 / c2 = two private coaches of the player, x1 = a stranger
insert into auth.users (id, email) values
  ('fa000000-0000-4000-8000-0000000000d1', 'bm-self@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000a1', 'bm-parent@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000f1', 'bm-family@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000c1', 'bm-coach@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000c2', 'bm-coach2@test.invalid'),
  ('fa000000-0000-4000-8000-0000000000e1', 'bm-stranger@test.invalid');
insert into players (id, first_name, last_name, birth_year) values
  ('fa000000-0000-4000-8000-000000000001', 'נועם', 'ל', 2012);
insert into player_guardians (player_id, user_id, relation) values
  ('fa000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-0000000000d1', 'self'),
  ('fa000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-0000000000a1', 'parent'),
  ('fa000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-0000000000f1', 'family');
insert into coaching_businesses (id, owner_id, name) values
  ('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-0000000000c1', 'דני'),
  ('fa000000-0000-4000-8000-0000000000b2', 'fa000000-0000-4000-8000-0000000000c2', 'רוני');
insert into coaching_player_links (business_id, player_id, approved_by) values
  ('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-0000000000c1'),
  ('fa000000-0000-4000-8000-0000000000b2', 'fa000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-0000000000c2');

set local role authenticated;
-- the player fills in their own measurement (weight, height, arm, chest, thigh)
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000d1');
select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date - 30,
  '{"height_cm": 152, "weight_kg": 41.5, "arm_cm": 22, "chest_cm": 70, "thigh_cm": 42}'::jsonb, '[]'::jsonb, 'אחרי אימון');
select pg_temp.check(jsonb_array_length(studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements') = 1, 'self sees own measurement');
select pg_temp.check((studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements' -> 0 ->> 'chest_cm')::numeric = 70, 'chest saved');
select pg_temp.check((studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements' -> 0 ->> 'mine')::boolean, 'marked as mine');
select pg_temp.check((select count(*) from player_measurements where player_id = 'fa000000-0000-4000-8000-000000000001') = 1, 'self reads the table');
select pg_temp.check(jsonb_array_length(studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'coaches') = 2
  and not (studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'coaches' -> 0 ->> 'share_body')::boolean, 'two coaches, none shared');
select pg_temp.expect_error($$select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date + 1, '{"weight_kg": 40}'::jsonb)$$, 'future');
select pg_temp.expect_error($$select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date, '{"weight_kg": 400}'::jsonb)$$, 'check');
select pg_temp.expect_error($$select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date, '{}'::jsonb)$$, 'some_value');

-- the parent sees it too and adds one
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000a1');
select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date, '{"height_cm": 153.5, "weight_kg": 42}'::jsonb);
select pg_temp.check(jsonb_array_length(studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements') = 2, 'parent sees both');
-- V1 private area still works for the parent
select pg_temp.check(jsonb_array_length(child_private_profile('fa000000-0000-4000-8000-000000000001') -> 'measurements') = 2, 'V1 private area');

-- the coaches see nothing until shared
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001') is null, 'coach: not shared');
select pg_temp.check(studio_body_metrics('fa000000-0000-4000-8000-000000000001') is null, 'coach: no family view');
select pg_temp.check((select count(*) from player_measurements) = 0, 'coach: table hidden');
select pg_temp.expect_error($$select add_body_measurement('fa000000-0000-4000-8000-000000000001', current_date, '{"weight_kg": 40}'::jsonb)$$, 'not allowed');
select pg_temp.expect_error($$select studio_set_share_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', true)$$, 'not authorized');

-- the player shares with coach 1 only
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000d1');
select studio_set_share_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', true);
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
select pg_temp.check(jsonb_array_length(studio_trainee_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001')) = 2, 'coach 1 sees both after sharing');
select pg_temp.check(not (studio_trainee_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001') -> 0 ? 'note'), 'coach: no note');
select pg_temp.check((select count(*) from player_measurements) = 0, 'coach: table still hidden');
-- coach 1 cannot read through the other coach's business
select pg_temp.check(studio_trainee_body('fa000000-0000-4000-8000-0000000000b2', 'fa000000-0000-4000-8000-000000000001') is null, 'coach 1 via business 2');
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c2');
select pg_temp.check(studio_trainee_body('fa000000-0000-4000-8000-0000000000b2', 'fa000000-0000-4000-8000-000000000001') is null, 'coach 2: not shared');

-- family follower and stranger: nothing
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000f1');
select pg_temp.check(studio_body_metrics('fa000000-0000-4000-8000-000000000001') is null, 'follower: no view');
select pg_temp.check((select count(*) from player_measurements) = 0, 'follower: table hidden');
select pg_temp.expect_error($$select studio_set_share_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', false)$$, 'not authorized');
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000e1');
select pg_temp.check(studio_body_metrics('fa000000-0000-4000-8000-000000000001') is null, 'stranger: no view');
select pg_temp.expect_error($$select studio_remove_body((select id from player_measurements limit 1))$$, 'not found');

-- the parent removes a mistaken row; the player turns sharing off
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000a1');
select studio_remove_body((studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements' -> 1 ->> 'id')::uuid);
select pg_temp.check(jsonb_array_length(studio_body_metrics('fa000000-0000-4000-8000-000000000001') -> 'measurements') = 1, 'removed');
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000d1');
select studio_set_share_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', false);
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001') is null, 'coach: sharing off');

-- an ended link stops sharing even if the switch stayed on
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000d1');
select studio_set_share_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001', true);
reset role;
update coaching_player_links set status = 'ended', ended_at = now() where business_id = 'fa000000-0000-4000-8000-0000000000b1';
set local role authenticated;
select pg_temp.as_user('fa000000-0000-4000-8000-0000000000c1');
select pg_temp.check(studio_trainee_body('fa000000-0000-4000-8000-0000000000b1', 'fa000000-0000-4000-8000-000000000001') is null, 'ended link hidden');
-- no direct writes
select pg_temp.expect_error($$insert into player_measurements (player_id, weight_kg) values ('fa000000-0000-4000-8000-000000000001', 40)$$, 'permission denied');
select pg_temp.expect_error($$update coaching_player_links set share_body = true$$, 'permission denied');
rollback;
