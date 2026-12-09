-- iPlays — a parent joins a team WITHOUT approval (user decision 2026-12-09: "לא הורה ולא מאמן צריך אישור,
-- רק מועדון"; card: parent without approval, coach WITH approval).
-- * request_join: a declared parent is approved on the spot, also when the team has staff.
--   Kept: a child who ALREADY has a declared parent still needs approval (stops a stranger claiming someone's child).
-- * request_join_with_child: a parent/player bringing their own existing child profile joins at once.
-- Coaches (team_claims) and followers ('family', approved by the child's parent) are unchanged.
-- Same signatures and grants; only the auto-approve condition changes. Rollback restores the old bodies.
begin;

create or replace function public.request_join(
  p_team uuid, p_player uuid default null, p_first text default '', p_last text default '',
  p_birth_year int default null, p_message text default '',
  p_relation text default 'parent', p_declare_parent boolean default false
)
returns uuid language plpgsql security definer set search_path = public as $$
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
  if p_relation = 'parent'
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
$$;

create or replace function public.request_join_with_child(p_team uuid, p_player uuid, p_message text default '')
returns uuid language plpgsql security definer set search_path = public as $$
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
  if true then
    perform attach_child_to_team(p_player, p_team, v_id);
    update join_requests set status = 'approved', reviewed_at = now() where id = v_id;
    perform write_audit('join.auto_approve', (select club_id from teams where id = p_team), 'join_request', v_id,
                        jsonb_build_object('team_id', p_team, 'user_id', auth.uid(), 'brings_player', true, 'self', v_self));
  end if;
  return v_id;
end;
$$;


commit;
