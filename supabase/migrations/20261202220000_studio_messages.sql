-- iplays studio — reminders before a session, and messages from the coach to trainees.
--
-- Run after 20261202200000_studio_booking.sql.
-- Rollback: supabase/rollback/20261202220000_studio_messages.down.sql
-- Additive only: one column with a default, two new tables, one index, two notification
-- kinds and new functions. No existing row is changed.
--
--   1. coaching_businesses.remind_hours (default 24, 0 = off): how long before a session the
--      booked families get a reminder. Reminders are queued by studio_queue_reminders():
--        * for one user when they open the app (studio_my_reminders), and
--        * for everyone when a scheduler calls studio_queue_all_reminders() (pg_cron, not
--          set up by this file; see docs/studio-reminders.md).
--      One reminder per user and session, never twice.
--   2. coaching_messages + coaching_message_recipients: the coach writes to all trainees,
--      a group, one trainee or the families booked to one session. Recipients are kept as
--      they were when the message was sent. Each family user gets one notification.
--      A "session reminder" from the coach is a message with kind 'reminder'.
--   3. Families read the messages addressed to their children (studio_family_messages);
--      the coach reads what they sent (studio_messages). The tables are closed to clients.

begin;

-- 0. notification kinds (keeps every kind already allowed) --------------------------------
do $$
declare v_def text; v_kinds text[];
begin
  if to_regclass('public.notification_outbox') is null then return; end if;
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conname = 'notification_outbox_kind_check' and conrelid = 'public.notification_outbox'::regclass;
  select coalesce(array_agg(distinct m[1]), '{}') into v_kinds
    from regexp_matches(coalesce(v_def, ''), '([a-z_]+)', 'g') m
   where m[1] not in ('kind', 'text', 'any', 'array', 'check', 'not', 'valid');
  v_kinds := v_kinds || array['coaching_reminder', 'coaching_message'];
  select array_agg(distinct k order by k) into v_kinds from unnest(v_kinds) k;
  alter table public.notification_outbox drop constraint if exists notification_outbox_kind_check;
  execute format('alter table public.notification_outbox add constraint notification_outbox_kind_check check (kind = any (%L::text[])) not valid', v_kinds);
end $$;

-- one reminder per user and session
create unique index if not exists notification_outbox_reminder_once
  on public.notification_outbox (user_id, ref_id) where kind = 'coaching_reminder';

-- 1. reminders ------------------------------------------------------------------------------
alter table public.coaching_businesses add column if not exists remind_hours int not null default 24;
alter table public.coaching_businesses drop constraint if exists coaching_businesses_remind_hours_check;
alter table public.coaching_businesses add constraint coaching_businesses_remind_hours_check check (remind_hours between 0 and 72);
grant update (remind_hours) on public.coaching_businesses to authenticated;

-- Queue the reminders that are due: for one user (p_user) or for everyone (null). Internal.
create or replace function public.studio_queue_reminders(p_user uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into public.notification_outbox (user_id, kind, title, body, url, ref_id)
  select distinct on (g.user_id, s.id) g.user_id, 'coaching_reminder',
         'תזכורת: ' || left(s.title, 80),
         p.first_name || ' · ' ||
           case when (s.starts_at at time zone 'Asia/Jerusalem')::date = (now() at time zone 'Asia/Jerusalem')::date then 'היום'
                when (s.starts_at at time zone 'Asia/Jerusalem')::date = (now() at time zone 'Asia/Jerusalem')::date + 1 then 'מחר'
                else to_char(s.starts_at at time zone 'Asia/Jerusalem', 'DD/MM') end
           || ' ב-' || to_char(s.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI') || ' · ' || left(s.venue, 80),
         '#studio/family/calendar', s.id
    from public.coaching_sessions s
    join public.coaching_businesses b on b.id = s.business_id
    join public.coaching_bookings x on x.session_id = s.id and x.status = 'booked'
    join public.players p on p.id = x.player_id
    join public.player_guardians g on g.player_id = x.player_id and g.relation in ('parent', 'self')
   where s.status = 'scheduled' and b.remind_hours > 0
     and s.starts_at > now() and s.starts_at <= now() + make_interval(hours => b.remind_hours)
     and (p_user is null or g.user_id = p_user)
   order by g.user_id, s.id, p.first_name
  on conflict (user_id, ref_id) where kind = 'coaching_reminder' do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- The app calls this when it opens: the caller's own due reminders.
create or replace function public.studio_my_reminders()
returns int language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 0; end if;
  return public.studio_queue_reminders(auth.uid());
end $$;

-- For a scheduler (pg_cron) only: everyone's due reminders.
create or replace function public.studio_queue_all_reminders()
returns int language sql security definer set search_path = '' as $$
  select public.studio_queue_reminders(null)
$$;

-- 2. messages -------------------------------------------------------------------------------
create table if not exists public.coaching_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  kind text not null default 'message' check (kind in ('message', 'reminder')),
  audience text not null check (audience in ('all', 'group', 'player', 'session')),
  target_id uuid,
  target_label text not null default '' check (char_length(target_label) <= 160),
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, business_id)
);
create index if not exists coaching_messages_business on public.coaching_messages (business_id, created_at desc);
create table if not exists public.coaching_message_recipients (
  message_id uuid not null,
  business_id uuid not null,
  player_id uuid not null,
  primary key (message_id, player_id),
  foreign key (message_id, business_id) references public.coaching_messages (id, business_id) on delete restrict,
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
create index if not exists coaching_message_recipients_player on public.coaching_message_recipients (player_id);
alter table public.coaching_messages enable row level security;
alter table public.coaching_message_recipients enable row level security;
revoke all on public.coaching_messages, public.coaching_message_recipients from anon, authenticated;

-- Send a message. p_audience: all | group | player | session; p_target: the group, player or
-- session (null for all). Returns {id, players, families}.
create or replace function public.studio_send_message(p_business uuid, p_audience text, p_target uuid, p_body text,
  p_kind text default 'message')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_players uuid[]; v_users uuid[]; v_label text := ''; v_name text; v_title text;
  s public.coaching_sessions%rowtype;
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if coalesce(char_length(trim(p_body)), 0) not between 1 and 1000 then raise exception 'bad message' using errcode = '22023'; end if;
  if p_kind not in ('message', 'reminder') then raise exception 'bad kind' using errcode = '22023'; end if;
  if (select count(*) from public.coaching_messages where business_id = p_business and created_at > now() - interval '1 day') >= 40 then
    raise exception 'too many messages' using errcode = '22023';
  end if;
  if p_audience = 'all' then
    v_players := array(select l.player_id from public.coaching_player_links l where l.business_id = p_business and l.status = 'active');
    v_label := 'כל המתאמנים';
  elsif p_audience = 'group' then
    select name into v_label from public.coaching_groups where id = p_target and business_id = p_business;
    if not found then raise exception 'not authorized' using errcode = '42501'; end if;
    v_players := array(select m.player_id from public.coaching_group_members m
      where m.group_id = p_target and public.coaching_link_active(p_business, m.player_id));
  elsif p_audience = 'player' then
    if not public.coaching_link_active(p_business, p_target) then raise exception 'not linked' using errcode = '42501'; end if;
    v_players := array[p_target];
    select first_name || coalesce(' ' || nullif(last_name, ''), '') into v_label from public.players where id = p_target;
  elsif p_audience = 'session' then
    select * into s from public.coaching_sessions where id = p_target and business_id = p_business;
    if not found then raise exception 'not authorized' using errcode = '42501'; end if;
    v_players := array(select x.player_id from public.coaching_bookings x where x.session_id = p_target and x.status = 'booked');
    v_label := left(s.title, 100) || ' · ' || to_char(s.starts_at at time zone 'Asia/Jerusalem', 'DD/MM HH24:MI');
  else
    raise exception 'bad audience' using errcode = '22023';
  end if;
  if cardinality(v_players) = 0 then raise exception 'no recipients' using errcode = '22023'; end if;
  if p_kind = 'reminder' and p_audience = 'session' and exists (select 1 from public.coaching_messages
      where business_id = p_business and kind = 'reminder' and target_id = p_target and created_at > now() - interval '30 minutes') then
    raise exception 'reminder sent' using errcode = '22023';
  end if;

  insert into public.coaching_messages (business_id, kind, audience, target_id, target_label, body)
  values (p_business, p_kind, p_audience, case when p_audience = 'all' then null else p_target end, left(coalesce(v_label, ''), 160), trim(p_body))
  returning id into v_id;
  insert into public.coaching_message_recipients (message_id, business_id, player_id)
  select distinct v_id, p_business, x from unnest(v_players) x;

  v_users := array(select distinct g.user_id from public.player_guardians g
    where g.player_id = any (v_players) and g.relation in ('parent', 'self'));
  select name into v_name from public.coaching_businesses where id = p_business;
  v_title := case when p_kind = 'reminder' then 'תזכורת מ' else 'הודעה מ' end || left(v_name, 100);
  if cardinality(v_users) > 0 then
    perform public.notify_users(v_users, null, 'coaching_message', v_title, left(trim(p_body), 300),
      '#studio/family/messages', v_id, null);
  end if;
  return jsonb_build_object('id', v_id, 'players', cardinality(v_players), 'families', cardinality(v_users));
end $$;

-- Delete a message the coach sent (families stop seeing it; notifications already sent stay).
create or replace function public.studio_delete_message(p_message uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.coaching_messages m join public.coaching_businesses b on b.id = m.business_id
      where m.id = p_message and b.owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  delete from public.coaching_message_recipients where message_id = p_message;
  delete from public.coaching_messages where id = p_message;
end $$;

-- The coach: messages sent, newest first.
create or replace function public.studio_messages(p_business uuid, p_limit int default 50)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'kind', m.kind, 'audience', m.audience, 'target_id', m.target_id, 'target_label', m.target_label,
      'body', m.body, 'created_at', m.created_at,
      'players', (select count(*) from public.coaching_message_recipients r where r.message_id = m.id)
    ) order by m.created_at desc), '[]'::jsonb)
  from (select * from public.coaching_messages
         where business_id = p_business
           and exists (select 1 from public.coaching_businesses b where b.id = p_business and b.owner_id = auth.uid())
         order by created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)) m
$$;

-- The family: messages to any of my children (one row per message), newest first.
create or replace function public.studio_family_messages(p_limit int default 50)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q.j order by q.created_at desc), '[]'::jsonb) from (
    select m.created_at, jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'body', m.body, 'created_at', m.created_at,
        'business_id', b.id, 'business_name', b.name, 'coach_phone', b.phone,
        'first_names', (select string_agg(p.first_name, ', ' order by p.first_name) from public.coaching_message_recipients r
                         join public.players p on p.id = r.player_id
                        where r.message_id = m.id and public.is_player_parent_or_self(r.player_id))) j
      from public.coaching_messages m join public.coaching_businesses b on b.id = m.business_id
     where auth.uid() is not null and exists (select 1 from public.coaching_message_recipients r
             where r.message_id = m.id and public.is_player_parent_or_self(r.player_id))
     order by m.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200)
  ) q
$$;

revoke all on function public.studio_queue_reminders(uuid), public.studio_my_reminders(), public.studio_queue_all_reminders(),
  public.studio_send_message(uuid, text, uuid, text, text), public.studio_delete_message(uuid),
  public.studio_messages(uuid, int), public.studio_family_messages(int)
  from public, anon, authenticated;
grant execute on function public.studio_my_reminders(), public.studio_send_message(uuid, text, uuid, text, text),
  public.studio_delete_message(uuid), public.studio_messages(uuid, int), public.studio_family_messages(int) to authenticated;

notify pgrst, 'reload schema';
commit;
