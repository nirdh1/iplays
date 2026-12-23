-- iPlays — alerts for the platform admin (Super Admin) about everything that needs their attention
-- (owner ask 2026-12-23: "show alerts for anything that needs attention: users joining, approvals,
-- requests").
--
-- Already notified before this file: a club waiting for approval (clubs_notify_request), a coach asking
-- to manage a team with no club admin (team_claim_notify), an account deletion request, app feedback.
-- New here:
--   1. a new user signs up                 -> bell (+ phone push where it is on) to every platform admin
--   2. a new coach opens a coaching business -> same
--   3. admin_attention(): what is waiting right now (clubs, team claims, deletion requests, new feedback,
--      sign-ups in the last 24 hours), for the banner the app shows to platform admins only.
-- Additive: one notification kind, two trigger functions + triggers, one read-only RPC. No row is changed.
-- Rollback: supabase/rollback/20261223130000_admin_attention_alerts.down.sql
begin;

-- ------------------------------------------------------------- kind 'admin_alert'

do $$
declare
  v_def text;
  v_kinds text[];
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
  where conname = 'notification_outbox_kind_check' and conrelid = 'public.notification_outbox'::regclass;
  select coalesce(array_agg(distinct m[1]), '{}') into v_kinds
  from regexp_matches(coalesce(v_def, ''), '([a-z_]+)', 'g') m
  where m[1] not in ('kind', 'text', 'any', 'array', 'check', 'not', 'valid');
  if 'admin_alert' = any (v_kinds) then
    return;
  end if;
  v_kinds := v_kinds || array['admin_alert'];
  select array_agg(distinct k order by k) into v_kinds from unnest(v_kinds) k;
  alter table public.notification_outbox drop constraint if exists notification_outbox_kind_check;
  execute format('alter table public.notification_outbox add constraint notification_outbox_kind_check check (kind = any (%L::text[])) not valid',
                 v_kinds);
end;
$$;

-- ------------------------------------------------------------- 1. new user

create or replace function public.admin_alert_new_user_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_users(
    (select coalesce(array_agg(user_id), '{}') from public.platform_admins where user_id <> new.id),
    null, 'admin_alert', 'משתמש/ת חדש/ה נרשם/ה',
    coalesce(nullif(new.full_name, ''), nullif(new.email, ''), nullif(new.phone, ''), ''),
    '#studio/admin/users', new.id, null);
  return new;
end $$;
revoke all on function public.admin_alert_new_user_trg() from public, anon, authenticated;

drop trigger if exists admin_alert_new_user on public.profiles;
create trigger admin_alert_new_user after insert on public.profiles
  for each row execute function public.admin_alert_new_user_trg();

-- ------------------------------------------------------------- 2. new coaching business

create or replace function public.admin_alert_new_business_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_users(
    (select coalesce(array_agg(user_id), '{}') from public.platform_admins where user_id <> new.owner_id),
    null, 'admin_alert', 'מאמן/ת חדש/ה פתח/ה עסק',
    coalesce(nullif(new.name, ''), ''),
    '#studio/admin/coaches', new.id, null);
  return new;
end $$;
revoke all on function public.admin_alert_new_business_trg() from public, anon, authenticated;

drop trigger if exists admin_alert_new_business on public.coaching_businesses;
create trigger admin_alert_new_business after insert on public.coaching_businesses
  for each row execute function public.admin_alert_new_business_trg();

-- ------------------------------------------------------------- 3. what is waiting now

-- Counts only, no names: platform admins only. Team claims count only those no club admin can answer
-- (the ones that reach the platform admin).
create or replace function public.admin_attention()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'not allowed';
  end if;
  return jsonb_build_object(
    'clubs', (select count(*) from public.clubs c
              where c.status = 'pending_verification' and c.archived_at is null),
    'team_claims', (select count(*) from public.team_claims tc
                    join public.teams t on t.id = tc.team_id
                    where tc.status = 'pending'
                      and not exists (select 1 from public.club_staff s
                                      where s.club_id = t.club_id and s.role in ('owner', 'admin'))),
    'deletions', (select count(*) from public.account_deletion_requests d where d.status = 'pending'),
    'feedback', (select count(*) from public.app_feedback f where f.status = 'new'),
    'new_users', (select count(*) from public.profiles p where p.created_at > now() - interval '24 hours'));
end $$;
revoke all on function public.admin_attention() from public, anon, authenticated;
grant execute on function public.admin_attention() to authenticated;

commit;
notify pgrst, 'reload schema';
