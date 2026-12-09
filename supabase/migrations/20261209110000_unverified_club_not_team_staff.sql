-- iPlays — a club that iPlays has not approved yet does not act as the staff of its teams
-- (user 2026-12-09: "clubs don't work yet; the parent just says which club, we merge later").
-- team_has_staff / team_staff_ids count a club's owner/admin/grants only when clubs.status = 'verified'.
-- Effect: requests and team notifications no longer go to the owner of a pending club, and a team whose only
-- "staff" is a pending club counts as unmanaged (parents join on the spot, a child's declared parent approves).
-- Access rules (my_level, can_see_team) are unchanged. Rollback restores the old bodies.
begin;

create or replace function public.team_has_staff(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members m where m.team_id = p_team and m.role in ('admin', 'coach'))
      or exists (select 1 from teams t join clubs c on c.id = t.club_id and c.status = 'verified'
                 join club_staff s on s.club_id = t.club_id
                 where t.id = p_team and s.role in ('owner', 'admin'))
      or exists (select 1 from teams t join clubs c on c.id = t.club_id and c.status = 'verified'
                 join permission_grants g on g.club_id = t.club_id
                 where t.id = p_team and g.domain = 'staff' and g.level >= 2
                   and (g.team_id = t.id or (g.team_id is null and (g.program_id = t.program_id or g.program_id is null))));
$$;

create or replace function public.team_staff_ids(p_team uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select m.user_id x from team_members m where m.team_id = p_team and m.role in ('admin', 'coach')
    union
    select s.user_id from teams t join clubs c on c.id = t.club_id and c.status = 'verified'
    join club_staff s on s.club_id = t.club_id
    where t.id = p_team and s.role in ('owner', 'admin')
  ) q;
$$;

commit;
