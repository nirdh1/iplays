begin;
create or replace function public.team_has_staff(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members m where m.team_id = p_team and m.role in ('admin', 'coach'))
      or exists (select 1 from teams t join club_staff s on s.club_id = t.club_id
                 where t.id = p_team and s.role in ('owner', 'admin'))
      or exists (select 1 from teams t join permission_grants g on g.club_id = t.club_id
                 where t.id = p_team and g.domain = 'staff' and g.level >= 2
                   and (g.team_id = t.id or (g.team_id is null and (g.program_id = t.program_id or g.program_id is null))));
$$;
create or replace function public.team_staff_ids(p_team uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select m.user_id x from team_members m where m.team_id = p_team and m.role in ('admin', 'coach')
    union
    select s.user_id from teams t join club_staff s on s.club_id = t.club_id
    where t.id = p_team and s.role in ('owner', 'admin')
  ) q;
$$;
commit;
