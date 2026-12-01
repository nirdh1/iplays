-- iplays studio — player profile card, team rides, and the coach's squad view.
--
-- Run after 20261130210000_studio_dashboard.sql.
-- Rollback: supabase/rollback/20261201100000_studio_profile.down.sql
-- Additive only: one new table (session photo albums) and new functions.
-- No existing table, column or row changes.
--
--   1. studio_set_player_profile(): a parent (or the player himself) sets the
--      strong foot, position and shirt number on the player's own card.
--   2. studio_child_profile(): the family's view of one child: card fields,
--      current teams, pending team join requests, and upcoming team trainings
--      and games with a carpool summary (only teams the caller is a member of,
--      same rule as the existing rides).
--   3. studio_roster_profile(): the coach's active trainees with strong foot,
--      secondary positions and current team names (for the squad mix).
--   4. studio_roster_games(): upcoming team games of the coach's active
--      trainees: date, opponent, home/away, competition. No venue, no other
--      children: the coach only learns when his own trainees play.
--   5. coaching_session_albums: a photo album per training, link only, the
--      same model as the team gallery (20261103400000): iplays stores no
--      photos; the coach pastes a share link of his own cloud album
--      (Google Photos, Drive, iCloud, OneDrive, Dropbox) after confirming the
--      sharing consent. Seen by the coach and by the families of the players
--      booked to that training. Removing hides it (removed_at); nothing is
--      deleted and nothing in the cloud is touched.

begin;

create or replace function public.studio_set_player_profile(
  p_player uuid, p_number int, p_position text, p_strong_foot text
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_team uuid;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_number is not null and p_number not between 0 and 99 then raise exception 'invalid number'; end if;
  if char_length(coalesce(p_position, '')) > 30 then raise exception 'position too long'; end if;
  if p_strong_foot is not null and p_strong_foot not in ('right', 'left', 'both') then
    raise exception 'bad strong foot' using errcode = '22023';
  end if;
  select team_id into v_team from public.players where id = p_player for update;
  update public.players
     set position = coalesce(trim(p_position), ''),
         strong_foot = p_strong_foot,
         shirt_number = case when v_team is null then p_number else shirt_number end
   where id = p_player;
end $$;

create or replace function public.studio_child_profile(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'strong_foot', (select strong_foot from public.players where id = p_player),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'team_id', t.id, 'name', t.name, 'club', coalesce(c.name, nullif(t.club, '')), 'sport', t.sport,
               'age_group', t.age_group, 'member', public.is_team_member(t.id))
             order by a.is_primary desc, t.name)
      from public.player_assignments a
      join public.teams t on t.id = a.team_id
      left join public.clubs c on c.id = t.club_id
      where a.player_id = p_player and a.ended_on is null), '[]'::jsonb),
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'team_id', t.id, 'name', t.name) order by r.created_at desc)
      from public.join_requests r join public.teams t on t.id = r.team_id
      where r.player_id = p_player and r.user_id = auth.uid() and r.status = 'pending'), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(e order by e->>'starts_at')
      from (
        select jsonb_build_object(
                 'kind', ev.kind, 'id', ev.id, 'team_id', ev.team_id, 'team_name', t.name, 'title', ev.title,
                 'starts_at', ev.starts_at, 'venue', ev.venue,
                 'drivers', (select count(*) from public.rides r
                             where r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
                 'free_seats', (select coalesce(sum(r.seats - (select count(*) from public.ride_passengers rp where rp.ride_id = r.id)), 0)
                                from public.rides r
                                where r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
                 'needs', (select count(*) from public.ride_needs n
                           where n.session_id is not distinct from ev.sid and n.match_id is not distinct from ev.mid),
                 'seated', exists (select 1 from public.rides r join public.ride_passengers rp on rp.ride_id = r.id
                                   where rp.player_id = p_player
                                     and r.session_id is not distinct from ev.sid and r.match_id is not distinct from ev.mid),
                 'needs_ride', exists (select 1 from public.ride_needs n where n.player_id = p_player
                                         and n.session_id is not distinct from ev.sid and n.match_id is not distinct from ev.mid)
               ) as e
        from (
          select 'training'::text as kind, s.id, s.team_id, s.title::text as title, s.starts_at, s.location::text as venue,
                 s.id as sid, null::uuid as mid
          from public.training_sessions s
          where not s.canceled and s.starts_at between now() - interval '2 hours' and now() + interval '21 days'
          union all
          select 'match', m.id, m.team_id, ('משחק מול ' || m.opponent)::text, m.starts_at, m.venue::text, null, m.id
          from public.team_matches m
          where m.status = 'scheduled' and m.starts_at between now() - interval '2 hours' and now() + interval '21 days'
        ) ev
        join public.teams t on t.id = ev.team_id
        where public.is_team_member(ev.team_id)
          and exists (select 1 from public.player_assignments a
                      where a.player_id = p_player and a.team_id = ev.team_id and a.ended_on is null)
        order by ev.starts_at
        limit 12
      ) x), '[]'::jsonb)
  );
end $$;

create or replace function public.studio_roster_profile(p_business uuid)
returns table (player_id uuid, strong_foot text, secondary_positions text[], team_names text[], sport text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.strong_foot, p.secondary_positions,
         coalesce(array_agg(t.name::text order by a.is_primary desc, t.name) filter (where t.id is not null), '{}'),
         (array_agg(t.sport::text order by a.is_primary desc) filter (where t.id is not null))[1]
  from public.coaching_player_links l
  join public.players p on p.id = l.player_id
  join public.coaching_businesses b on b.id = l.business_id
  left join public.player_assignments a on a.player_id = p.id and a.ended_on is null
  left join public.teams t on t.id = a.team_id
  where b.id = p_business and b.owner_id = auth.uid() and l.status = 'active'
  group by p.id, p.strong_foot, p.secondary_positions
$$;

create or replace function public.studio_roster_games(p_business uuid, p_days int default 14)
returns table (player_id uuid, match_id uuid, team_name text, starts_at timestamptz, opponent text, home boolean, competition text)
language sql stable security definer set search_path = '' as $$
  select l.player_id, m.id, t.name::text, m.starts_at, m.opponent::text, m.home, m.competition::text
  from public.coaching_player_links l
  join public.coaching_businesses b on b.id = l.business_id
  join public.player_assignments a on a.player_id = l.player_id and a.ended_on is null
  join public.teams t on t.id = a.team_id
  join public.team_matches m on m.team_id = a.team_id
  where b.id = p_business and b.owner_id = auth.uid() and l.status = 'active'
    and m.status = 'scheduled'
    and m.starts_at between now() - interval '3 hours' and now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 60))
  order by m.starts_at
$$;

-- ------------------------------------------------------------ session albums

create table if not exists public.coaching_session_albums (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  session_id uuid not null references public.coaching_sessions (id) on delete restrict,
  title text not null default '' check (char_length(title) <= 60),
  provider text not null check (provider in ('google_drive', 'google_photos', 'icloud', 'onedrive', 'dropbox')),
  url text not null,
  consent_at timestamptz not null,
  consent_by uuid not null references auth.users (id) on delete restrict,
  consent_version text not null check (char_length(consent_version) <= 20),
  created_by uuid not null references auth.users (id) on delete restrict default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint coaching_session_albums_link_ok check (public.gallery_link_ok(provider, url))
);
create index if not exists coaching_session_albums_session_idx on public.coaching_session_albums (session_id) where removed_at is null;
alter table public.coaching_session_albums enable row level security;
revoke all on public.coaching_session_albums from anon, authenticated;
-- no direct reads or writes: everything goes through the functions below

create or replace function public.studio_can_see_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coaching_sessions s join public.coaching_businesses b on b.id = s.business_id
                 where s.id = p_session and b.owner_id = auth.uid())
      or exists (select 1 from public.coaching_bookings k
                 where k.session_id = p_session and k.status = 'booked' and public.is_player_parent_or_self(k.player_id));
$$;

create or replace function public.studio_session_albums(p_session uuid)
returns table (id uuid, session_id uuid, title text, provider text, url text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.session_id, a.title, a.provider, a.url, a.created_at
  from public.coaching_session_albums a
  where a.session_id = p_session and a.removed_at is null and public.studio_can_see_session(p_session)
  order by a.created_at desc
$$;

-- Albums of trainings this player was booked to, newest training first.
create or replace function public.studio_player_albums(p_player uuid)
returns table (id uuid, session_id uuid, session_title text, starts_at timestamptz, title text, provider text, url text)
language sql stable security definer set search_path = '' as $$
  select a.id, s.id, s.title::text, s.starts_at, a.title, a.provider, a.url
  from public.coaching_session_albums a
  join public.coaching_sessions s on s.id = a.session_id
  join public.coaching_bookings k on k.session_id = s.id and k.player_id = p_player and k.status = 'booked'
  where a.removed_at is null and public.is_player_parent_or_self(p_player)
  order by s.starts_at desc, a.created_at desc
  limit 30
$$;

create or replace function public.studio_add_session_album(
  p_session uuid, p_title text, p_provider text, p_url text, p_consent boolean, p_consent_version text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_business uuid; v_id uuid;
begin
  select s.business_id into v_business
  from public.coaching_sessions s join public.coaching_businesses b on b.id = s.business_id
  where s.id = p_session and b.owner_id = auth.uid();
  if auth.uid() is null or v_business is null then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_consent is not true then raise exception 'consent required'; end if;
  if not public.gallery_link_ok(p_provider, btrim(p_url)) then raise exception 'bad link'; end if;
  if (select count(*) from public.coaching_session_albums where session_id = p_session and removed_at is null) >= 10 then
    raise exception 'too many albums';
  end if;
  insert into public.coaching_session_albums (business_id, session_id, title, provider, url, consent_at, consent_by, consent_version)
  values (v_business, p_session, left(btrim(coalesce(p_title, '')), 60), p_provider, btrim(p_url), now(), auth.uid(),
          left(coalesce(nullif(btrim(p_consent_version), ''), 'v1'), 20))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.studio_remove_session_album(p_album uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.coaching_session_albums a set removed_at = now()
  from public.coaching_businesses b
  where a.id = p_album and b.id = a.business_id and b.owner_id = auth.uid() and a.removed_at is null;
  if not found then raise exception 'not authorized' using errcode = '42501'; end if;
end $$;

revoke all on function public.studio_can_see_session(uuid), public.studio_session_albums(uuid), public.studio_player_albums(uuid),
  public.studio_add_session_album(uuid, text, text, text, boolean, text), public.studio_remove_session_album(uuid) from public, anon;
grant execute on function public.studio_can_see_session(uuid), public.studio_session_albums(uuid), public.studio_player_albums(uuid),
  public.studio_add_session_album(uuid, text, text, text, boolean, text), public.studio_remove_session_album(uuid) to authenticated;

revoke all on function public.studio_set_player_profile(uuid, int, text, text), public.studio_child_profile(uuid),
  public.studio_roster_profile(uuid), public.studio_roster_games(uuid, int) from public, anon;
grant execute on function public.studio_set_player_profile(uuid, int, text, text), public.studio_child_profile(uuid),
  public.studio_roster_profile(uuid), public.studio_roster_games(uuid, int) to authenticated;

commit;
