-- iplays studio — the coach can type and edit his own data.
--
-- Run after 20261201120000_studio_team_schedule.sql.
-- Rollback: supabase/rollback/20261202100000_studio_coach_manage.down.sql
-- Additive only: new columns with defaults, one new table, new functions, wider grants
-- for the business owner. No row is changed or deleted.
--
--   1. coaching_businesses: phone, bio, default price / venue / length of a session.
--      The owner may update these columns (and name, sport) directly.
--   2. coaching_sessions.price: price of one session (optional). Edited through
--      studio_update_session(), which keeps update_coaching_session()'s rules
--      (owner only, not cancelled, capacity >= bookings, families told of a new time or place).
--   3. coaching_trainee_details: the coach's private card per trainee (contact name and
--      phone, price, notes). Only the business owner sees it; families never do.
--   4. studio_add_trainee(): the coach adds a child by name, before the family has an
--      account. studio_trainee_invite() makes a one-use link for that child, and
--      studio_claim_trainee() lets the parent (or the 18+ player) take the existing
--      record, so no duplicate child is made. A child that already has a parent can't be claimed.
--   5. coaching_ledger: the owner may correct an entry (amount, date, category, note, player).

begin;

-- 1. business settings ----------------------------------------------------------------
alter table public.coaching_businesses
  add column if not exists phone text not null default '',
  add column if not exists bio text not null default '',
  add column if not exists default_price numeric(8, 2),
  add column if not exists default_venue text not null default '',
  add column if not exists default_minutes int not null default 60;
alter table public.coaching_businesses drop constraint if exists coaching_businesses_manage_check;
alter table public.coaching_businesses add constraint coaching_businesses_manage_check check (
  char_length(phone) <= 30 and char_length(bio) <= 600 and char_length(default_venue) <= 250
  and (default_price is null or default_price between 0 and 10000)
  and default_minutes between 15 and 240);
grant update (name, sport, phone, bio, default_price, default_venue, default_minutes) on public.coaching_businesses to authenticated;

-- 2. price of a session -----------------------------------------------------------------
alter table public.coaching_sessions add column if not exists price numeric(8, 2);
alter table public.coaching_sessions drop constraint if exists coaching_sessions_price_check;
alter table public.coaching_sessions add constraint coaching_sessions_price_check check (price is null or price between 0 and 10000);

create or replace function public.studio_update_session(
  p_session uuid, p_title text, p_starts timestamptz, p_ends timestamptz, p_venue text, p_capacity int, p_price numeric
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_price is not null and (p_price < 0 or p_price > 10000) then raise exception 'bad price' using errcode = '22023'; end if;
  -- owner check, cancelled check, capacity and the family notice all live here
  perform public.update_coaching_session(p_session, p_title, p_starts, p_ends, p_venue, p_capacity);
  update public.coaching_sessions set price = p_price where id = p_session;
end $$;

-- 3. the coach's private card per trainee ------------------------------------------------
create table if not exists public.coaching_trainee_details (
  business_id uuid not null,
  player_id uuid not null,
  contact_name text not null default '' check (char_length(contact_name) <= 80),
  contact_phone text not null default '' check (char_length(contact_phone) <= 30),
  price numeric(8, 2) check (price is null or price between 0 and 10000),
  notes text not null default '' check (char_length(notes) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (business_id, player_id),
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
alter table public.coaching_trainee_details enable row level security;
revoke all on public.coaching_trainee_details from anon, authenticated;
grant select, insert, update (contact_name, contact_phone, price, notes, updated_at) on public.coaching_trainee_details to authenticated;
drop policy if exists trainee_details_owner_read on public.coaching_trainee_details;
create policy trainee_details_owner_read on public.coaching_trainee_details for select to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists trainee_details_owner_insert on public.coaching_trainee_details;
create policy trainee_details_owner_insert on public.coaching_trainee_details for insert to authenticated with check (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists trainee_details_owner_update on public.coaching_trainee_details;
create policy trainee_details_owner_update on public.coaching_trainee_details for update to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- 4. coach adds a child; the family claims it with a personal link ----------------------
alter table public.coaching_invites add column if not exists player_id uuid references public.players (id) on delete restrict;

create or replace function public.studio_add_trainee(p_business uuid, p_first text, p_last text, p_birth_year int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_player uuid;
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_first, ''))) not between 1 and 40 or char_length(trim(coalesce(p_last, ''))) > 40 then
    raise exception 'bad name' using errcode = '22023';
  end if;
  insert into public.players (team_id, first_name, last_name, birth_year)
  values (null, trim(p_first), trim(coalesce(p_last, '')), p_birth_year)
  returning id into v_player;
  insert into public.coaching_player_links (business_id, player_id, approved_by) values (p_business, v_player, auth.uid());
  return v_player;
end $$;

-- One-use link, 14 days, for one trainee the coach added (no parent yet).
create or replace function public.studio_trainee_invite(p_business uuid, p_player uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid())
     or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if exists (select 1 from public.player_guardians where player_id = p_player) then
    raise exception 'already has a family' using errcode = '23505';
  end if;
  insert into public.coaching_invites (business_id, max_uses, player_id, expires_at)
  values (p_business, 1, p_player, now() + interval '14 days')
  returning token into v_token;
  return v_token;
end $$;

-- Has this trainee a family account yet? (Only the trainee's coach may ask.)
create or replace function public.studio_trainee_has_family(p_business uuid, p_player uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.player_guardians g where g.player_id = p_player)
  from public.coaching_businesses b
  where b.id = p_business and b.owner_id = auth.uid() and public.coaching_link_active(p_business, p_player)
$$;

-- What a personal link points to, for the join screen (null when not a personal link or not valid).
create or replace function public.studio_invite_trainee(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('player_id', p.id, 'first_name', p.first_name, 'birth_year', p.birth_year)
  from public.coaching_invites i join public.players p on p.id = i.player_id
  where i.token = p_token and i.expires_at > now() and i.revoked_at is null
    and (i.max_uses is null or i.uses < i.max_uses)
    and auth.uid() is not null
    and not exists (select 1 from public.player_guardians g where g.player_id = p.id)
$$;

create or replace function public.studio_claim_trainee(p_token uuid, p_self boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.player_id is null or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses) then
    raise exception 'invalid invite' using errcode = '22023';
  end if;
  perform 1 from public.players where id = v_inv.player_id for update;
  if exists (select 1 from public.player_guardians where player_id = v_inv.player_id) then
    raise exception 'already has a family' using errcode = '23505';
  end if;
  insert into public.player_guardians (player_id, user_id, relation)
  values (v_inv.player_id, auth.uid(), case when p_self then 'self' else 'parent' end);
  update public.coaching_invites set uses = uses + 1 where token = p_token;
  return v_inv.player_id;
end $$;

-- A personal link is only for claiming that one child, never for linking another one.
create or replace function public.accept_coaching_invite(p_token uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses)
     or v_inv.player_id is not null then
    raise exception 'invalid invite';
  end if;
  if public.coaching_link_active(v_inv.business_id, p_player) then return; end if;
  insert into public.coaching_player_links (business_id, player_id, approved_by)
  values (v_inv.business_id, p_player, auth.uid())
  on conflict (business_id, player_id) do update
    set status = 'active', ended_at = null, ended_by = null, end_reason = '', approved_by = auth.uid();
  update public.coaching_invites set uses = uses + 1 where token = p_token;
end $$;

-- 5. ledger corrections ------------------------------------------------------------------
grant update (kind, category, amount, occurred_on, note, player_id) on public.coaching_ledger to authenticated;
drop policy if exists ledger_owner_update on public.coaching_ledger;
create policy ledger_owner_update on public.coaching_ledger for update to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
    and (player_id is null or exists (select 1 from public.coaching_player_links l
                                      where l.business_id = coaching_ledger.business_id and l.player_id = coaching_ledger.player_id)));

revoke all on function public.studio_update_session(uuid, text, timestamptz, timestamptz, text, int, numeric),
  public.studio_add_trainee(uuid, text, text, int), public.studio_trainee_invite(uuid, uuid),
  public.studio_invite_trainee(uuid), public.studio_claim_trainee(uuid, boolean),
  public.studio_trainee_has_family(uuid, uuid) from public, anon;
grant execute on function public.studio_update_session(uuid, text, timestamptz, timestamptz, text, int, numeric),
  public.studio_add_trainee(uuid, text, text, int), public.studio_trainee_invite(uuid, uuid),
  public.studio_invite_trainee(uuid), public.studio_claim_trainee(uuid, boolean),
  public.studio_trainee_has_family(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
