-- Test for 20261206210000_security_club_powers.sql: a new (unverified) club cannot adopt
-- other teams or move venue pins; a verified club still can adopt; helpers not callable.
\set ON_ERROR_STOP 1
begin;
insert into auth.users (id, email) values
  ('5ec00000-0000-4000-8000-0000000000f1', 'rogue@sec.invalid'),
  ('5ec00000-0000-4000-8000-0000000000c1', 'coach@sec.invalid');
insert into teams (id, name, created_by) values ('5ec00000-0000-4000-8000-00000000000a', 'Imported U12', '5ec00000-0000-4000-8000-0000000000c1');
delete from team_members where team_id = '5ec00000-0000-4000-8000-00000000000a';
insert into team_matches (team_id, starts_at, opponent, venue) values
  ('5ec00000-0000-4000-8000-00000000000a', now() + interval '2 days', 'X', 'Sec Field');

-- the rogue opens a club and tries to take the team and move the venue
select set_config('request.jwt.claim.sub', '5ec00000-0000-4000-8000-0000000000f1', true);
set local role authenticated;
select set_config('sec.club', public.create_club('Rogue FC', '')::text, true);
do $$
begin
  begin
    perform public.adopt_team('5ec00000-0000-4000-8000-00000000000a', current_setting('sec.club')::uuid, null);
    raise exception 'FAIL: unverified club adopted a team';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_venue_location('Sec Field', 'Fake 1', null, null);
    raise exception 'FAIL: new club moved a venue';
  exception when insufficient_privilege then null;
  end;
  if public.can('5ec00000-0000-4000-8000-00000000000a', 'medical', 1) then
    raise exception 'FAIL: rogue has medical access';
  end if;
end $$;
reset role;

-- once iPlays verifies the club, adopting works as before
update clubs set status = 'verified' where id = current_setting('sec.club')::uuid;
set local role authenticated;
select public.adopt_team('5ec00000-0000-4000-8000-00000000000a', current_setting('sec.club')::uuid, null);
-- and now its own team plays at the venue, so the club admin may set it
select public.set_venue_location('Sec Field', 'Real 1', null, null) = 'admin' as ok \gset
reset role;
-- FAIL here (division by zero) = a verified club admin could not set its own venue
select 1 / (case when :'ok'::boolean then 1 else 0 end) as verified_admin_sets_venue;

do $$
begin
  if has_function_privilege('authenticated', 'public.player_team_ids(uuid)', 'execute')
     or has_function_privilege('anon', 'public.player_in_club(uuid,uuid)', 'execute') then
    raise exception 'FAIL: helper still callable';
  end if;
end $$;
rollback;
\echo 'security club powers: PASS'
