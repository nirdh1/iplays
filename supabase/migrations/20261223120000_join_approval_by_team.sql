-- Join approval: a coach approves new parents; on a team with no staff, a parent already in the team
-- approves. Only the first parent of a team with no staff joins right away (user decision 2026-12-23).
begin;

create or replace function public.team_has_parent_member(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where team_id = p_team and role = 'parent' and not is_follower);
$$;

create or replace function public.is_team_parent_member(p_team uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where team_id = p_team and user_id = auth.uid()
                 and role = 'parent' and not is_follower);
$$;

revoke execute on function public.team_has_parent_member(uuid) from public, anon;
revoke execute on function public.is_team_parent_member(uuid) from public, anon;
grant execute on function public.team_has_parent_member(uuid) to authenticated;
grant execute on function public.is_team_parent_member(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.request_join(p_team uuid, p_player uuid DEFAULT NULL::uuid, p_first text DEFAULT ''::text, p_last text DEFAULT ''::text, p_birth_year integer DEFAULT NULL::integer, p_message text DEFAULT ''::text, p_relation text DEFAULT 'parent'::text, p_declare_parent boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_player uuid;
  v_declaration constant text := 'אני מצהיר/ה שאני ההורה או האפוטרופוס החוקי של הילד/ה';
begin
  if p_relation not in ('parent', 'family') then
    raise exception 'relation must be parent or family' using errcode = '22023';
  end if;
  if p_relation = 'parent' and not coalesce(p_declare_parent, false) then
    raise exception 'parent declaration required' using errcode = '22023';
  end if;
  if p_relation = 'family' and p_player is null then
    raise exception 'follow requests need an existing child' using errcode = '22023';
  end if;
  if p_relation = 'family' and not exists (
    select 1 from player_guardians where player_id = p_player and relation = 'parent'
  ) then
    raise exception 'child has no parent yet' using errcode = '22023';
  end if;
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from teams where id = p_team and archived_at is null) then
    raise exception 'team not found' using errcode = 'P0002';
  end if;
  if p_player is not null and not exists (
    select 1 from player_assignments where player_id = p_player and team_id = p_team and ended_on is null
  ) then
    raise exception 'player not in this team' using errcode = '22023';
  end if;
  if p_player is not null and exists (select 1 from player_guardians where player_id = p_player and user_id = auth.uid())
     and is_team_member(p_team) then
    raise exception 'already linked' using errcode = '23505';
  end if;
  insert into join_requests (team_id, user_id, player_id, child_first, child_last, birth_year, message,
                             relation, declaration, declared_at)
  values (p_team, auth.uid(), p_player, trim(coalesce(p_first, '')), trim(coalesce(p_last, '')), p_birth_year,
          trim(coalesce(p_message, '')), p_relation,
          case when p_relation = 'parent' then v_declaration else '' end,
          case when p_relation = 'parent' then now() end)
  returning id into v_id;

  -- a declared parent gets in right away (user decision 2026-12-09)
  -- (an existing child that already has a declared parent still goes through approval)
  if p_relation = 'parent' and not team_has_staff(p_team) and not team_has_parent_member(p_team)
     and (p_player is null or not exists (select 1 from player_guardians where player_id = p_player and relation = 'parent')) then
    insert into team_members (team_id, user_id, role) values (p_team, auth.uid(), 'parent')
    on conflict (team_id, user_id) do nothing;
    v_player := p_player;
    if v_player is null then
      insert into players (team_id, first_name, last_name, birth_year, created_by)
      values (p_team, left(trim(p_first), 40), left(trim(coalesce(p_last, '')), 40), p_birth_year, auth.uid())
      returning id into v_player;
    end if;
    insert into player_guardians (player_id, user_id, relation) values (v_player, auth.uid(), 'parent')
    on conflict (player_id, user_id) do update set relation = 'parent';
    update join_requests set status = 'approved', player_id = v_player, reviewed_at = now() where id = v_id;
    perform write_audit('join.auto_approve', (select club_id from teams where id = p_team), 'join_request', v_id,
                        jsonb_build_object('team_id', p_team, 'user_id', auth.uid()));
  end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.request_join_with_child(p_team uuid, p_player uuid, p_message text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_self boolean;
  p players%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not is_player_owner(p_player) then
    raise exception 'only the child''s parent or the player can do this' using errcode = '42501';
  end if;
  v_self := not is_player_parent(p_player);
  if not exists (select 1 from teams where id = p_team and archived_at is null) then
    raise exception 'team not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from player_assignments where player_id = p_player and team_id = p_team and ended_on is null) then
    raise exception 'already linked' using errcode = '23505';
  end if;
  select * into p from players where id = p_player;
  insert into join_requests (team_id, user_id, player_id, child_first, child_last, birth_year, message,
                             relation, declaration, declared_at, brings_player)
  values (p_team, auth.uid(), p_player, left(p.first_name, 40), left(coalesce(p.last_name, ''), 40), p.birth_year,
          left(trim(coalesce(p_message, '')), 300), 'parent',
          case when v_self then 'אני השחקן/ית ובעל/ת הפרופיל' else 'אני מצהיר/ה שאני ההורה או האפוטרופוס החוקי של הילד/ה' end,
          now(), true)
  returning id into v_id;

  -- the profile's owner (parent or the player) gets in right away (user decision 2026-12-09)
  if not team_has_staff(p_team) and not team_has_parent_member(p_team) then
    perform attach_child_to_team(p_player, p_team, v_id);
    update join_requests set status = 'approved', reviewed_at = now() where id = v_id;
    perform write_audit('join.auto_approve', (select club_id from teams where id = p_team), 'join_request', v_id,
                        jsonb_build_object('team_id', p_team, 'user_id', auth.uid(), 'brings_player', true, 'self', v_self));
  end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.review_join_request(p_id uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r join_requests%rowtype;
  v_player uuid;
  v_club uuid;
begin
  select * into r from join_requests where id = p_id for update;
  if not found or r.status <> 'pending' then
    raise exception 'request not found' using errcode = 'P0002';
  end if;
  if r.brings_player and not (
       can(r.team_id, 'staff', 2)
       or (not team_has_staff(r.team_id) and (is_platform_admin() or is_team_parent_member(r.team_id)))
     ) then
    raise exception 'not allowed to approve requests for this team' using errcode = '42501';
  end if;
  if r.relation = 'parent' and not r.brings_player and not (
       can(r.team_id, 'staff', 2)
       or (r.player_id is not null and is_player_parent(r.player_id))
       or (not team_has_staff(r.team_id) and (is_platform_admin() or is_team_parent_member(r.team_id)))
     ) then
    raise exception 'not allowed to approve requests for this team' using errcode = '42501';
  end if;
  if r.relation = 'family' and not is_player_parent(r.player_id) then
    raise exception 'only the child''s parent can approve followers' using errcode = '42501';
  end if;

  if p_approve and r.brings_player then
    perform attach_child_to_team(r.player_id, r.team_id, r.id);
    v_player := r.player_id;
  elsif p_approve then
    insert into team_members (team_id, user_id, role, is_follower) values (r.team_id, r.user_id, 'parent', r.relation = 'family')
    on conflict (team_id, user_id) do update set is_follower = team_members.is_follower and excluded.is_follower;
    v_player := r.player_id;
    if v_player is null then
      insert into players (team_id, first_name, last_name, birth_year, created_by)
      values (r.team_id, left(r.child_first, 40), left(r.child_last, 40), r.birth_year, r.user_id)
      returning id into v_player;
    end if;
    insert into player_guardians (player_id, user_id, relation, kinship, added_by)
    values (v_player, r.user_id, r.relation, case when r.relation = 'family' then left(r.message, 30) else '' end, auth.uid())
    on conflict (player_id, user_id) do update
      set relation = case when excluded.relation = 'parent' then 'parent' else player_guardians.relation end;
  end if;

  update join_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      player_id = coalesce(v_player, player_id), reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_id;
  select club_id into v_club from teams where id = r.team_id;
  perform write_audit(case when p_approve then 'join.approve' else 'join.reject' end, v_club, 'join_request', p_id,
                      jsonb_build_object('team_id', r.team_id, 'user_id', r.user_id, 'brings_player', r.brings_player));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.pending_join_requests(p_team uuid)
 RETURNS TABLE(id uuid, user_id uuid, requester text, player_id uuid, child_name text, birth_year integer, message text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id, r.user_id, coalesce(nullif(pr.full_name, ''), coalesce(pr.email, pr.phone, '')),
         r.player_id,
         coalesce(nullif(trim(p.first_name || ' ' || p.last_name), ''), trim(r.child_first || ' ' || r.child_last)),
         coalesce(p.birth_year, r.birth_year), r.message, r.created_at
  from join_requests r
  left join profiles pr on pr.id = r.user_id
  left join players p on p.id = r.player_id
  where r.team_id = p_team and r.status = 'pending' and r.relation = 'parent'
    and (can(p_team, 'staff', 2) or (not team_has_staff(p_team) and is_team_parent_member(p_team)))
  order by r.created_at;
$function$
;

CREATE OR REPLACE FUNCTION public.notify_join_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r join_requests%rowtype;
  v_who text;
  v_child text;
  v_team text;
  v_to uuid[];
  v_url text;
begin
  select * into r from join_requests where id = new.id;
  if not found or r.status <> 'pending' then
    return null;
  end if;
  select coalesce(nullif(full_name, ''), 'משתמש/ת') into v_who from profiles where id = r.user_id;
  select name into v_team from teams where id = r.team_id;
  v_child := coalesce((select trim(first_name || ' ' || last_name) from players where id = r.player_id),
                      trim(r.child_first || ' ' || r.child_last));
  if r.relation = 'parent' and team_has_staff(r.team_id) then
    v_to := team_staff_ids(r.team_id);
    v_url := '#myteam/' || r.team_id;
  else
    -- followers, and parents on a team with no staff: the child's declared parent
    select coalesce(array_agg(user_id), '{}') into v_to
    from player_guardians where player_id = r.player_id and relation = 'parent';
    v_url := '#family';
    -- a parent on a team with no staff: the parents already in the team approve
    if r.relation = 'parent' then
      select coalesce(array_agg(distinct u), '{}') into v_to
      from (select unnest(v_to) u
            union select m.user_id from team_members m
            where m.team_id = r.team_id and m.role = 'parent' and not m.is_follower and m.user_id <> r.user_id) x;
      v_url := '#myteam/' || r.team_id;
    end if;
  end if;
  perform notify_users(v_to, r.team_id, 'join_request',
    'בקשה ממתינה לאישורך',
    coalesce(v_who, 'משתמש/ת') || case r.relation when 'family' then ' רוצה לעקוב אחרי ' else ' (הורה) של ' end
      || v_child || ' · ' || coalesce(v_team, ''),
    v_url, r.id, null);
  return null;
end;
$function$
;


drop policy if exists join_requests_select on public.join_requests;
create policy join_requests_select on public.join_requests for select using (
  user_id = auth.uid()
  or (relation = 'parent' and (can(team_id, 'staff', 2) or (not team_has_staff(team_id) and is_team_parent_member(team_id))))
  or (relation = 'family' and is_player_parent(player_id))
);

commit;
