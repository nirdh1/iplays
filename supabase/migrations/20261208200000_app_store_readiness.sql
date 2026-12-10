-- iPlays — ready for Google Play and the App Store (2026-12-08).
-- 1. native_push_tokens: phone notifications for the store app (FCM on Android, APNs on iPhone),
--    next to the existing Web Push subscriptions. Sent by supabase/functions/notify-dispatch.
-- 2. account_deletion_requests: "delete my account" inside the app (required by Apple 5.1.1(v)
--    and Google Play). The user asks in the app; every platform admin gets a bell + push; the
--    admin deletes in #studio/admin/deletions (admin_delete_account). Nothing is deleted by
--    this file. Additive only: new tables + functions, no change to existing rows.
begin;

-- 1. store-app push tokens ------------------------------------------------------------------
create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  token text not null unique check (char_length(token) between 10 and 4096),
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists native_push_tokens_user_idx on public.native_push_tokens (user_id);
alter table public.native_push_tokens enable row level security;
drop policy if exists native_push_tokens_own on public.native_push_tokens;
create policy native_push_tokens_own on public.native_push_tokens for select to authenticated using (user_id = auth.uid());
revoke all on public.native_push_tokens from public, anon, authenticated;
grant select on public.native_push_tokens to authenticated;

-- a phone may change hands (sign out, another user signs in): the token moves to the new user
create or replace function public.save_native_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_platform not in ('ios', 'android') then raise exception 'bad platform'; end if;
  insert into native_push_tokens (user_id, token, platform)
  values (auth.uid(), p_token, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

create or replace function public.forget_native_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from native_push_tokens where token = p_token and user_id = auth.uid();
$$;

revoke all on function public.save_native_push_token(text, text), public.forget_native_push_token(text) from public, anon;
grant execute on function public.save_native_push_token(text, text), public.forget_native_push_token(text) to authenticated;

-- 2. account deletion -----------------------------------------------------------------------
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text not null default '',
  reason text not null default '' check (char_length(reason) <= 500),
  status text not null default 'pending' check (status in ('pending', 'cancelled', 'done', 'blocked')),
  note text not null default '' check (char_length(note) <= 1000),
  requested_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references auth.users (id) on delete set null
);
create unique index if not exists account_deletion_one_pending on public.account_deletion_requests (user_id) where status = 'pending';
alter table public.account_deletion_requests enable row level security;
drop policy if exists account_deletion_read on public.account_deletion_requests;
create policy account_deletion_read on public.account_deletion_requests for select to authenticated
  using (user_id = auth.uid() or is_platform_admin());
revoke all on public.account_deletion_requests from public, anon, authenticated;
grant select on public.account_deletion_requests to authenticated;

create or replace function public.request_account_deletion(p_reason text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_email text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into v_id from account_deletion_requests where user_id = auth.uid() and status = 'pending';
  if v_id is not null then return v_id; end if;
  select coalesce(email, '') into v_email from auth.users where id = auth.uid();
  insert into account_deletion_requests (user_id, email, reason)
  values (auth.uid(), coalesce(v_email, ''), left(coalesce(p_reason, ''), 500))
  returning id into v_id;
  perform notify_users(
    (select coalesce(array_agg(user_id), '{}') from platform_admins),
    null, 'team_claim', 'בקשה למחיקת חשבון', coalesce(v_email, ''), '#studio/admin/deletions', v_id, null);
  return v_id;
end;
$$;

create or replace function public.cancel_account_deletion()
returns void language sql security definer set search_path = public as $$
  update account_deletion_requests set status = 'cancelled', handled_at = now()
  where user_id = auth.uid() and status = 'pending';
$$;

-- Super Admin: deletes the login and everything tied to it (cascade). When other records still
-- need the account (for example a coaching business it owns), nothing is deleted: the request is
-- marked 'blocked' with the reason, for the admin to handle and try again.
create or replace function public.admin_delete_account(p_request uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  r account_deletion_requests;
begin
  if not is_platform_admin() then raise exception 'not allowed'; end if;
  select * into r from account_deletion_requests where id = p_request for update;
  if r.id is null then raise exception 'not found'; end if;
  if r.status not in ('pending', 'blocked') then return r.status; end if;
  if r.user_id = auth.uid() then raise exception 'cannot delete your own admin account here'; end if;
  begin
    delete from native_push_tokens where user_id = r.user_id;
    delete from push_subscriptions where user_id = r.user_id;
    delete from auth.users where id = r.user_id;
  exception when others then
    update account_deletion_requests set status = 'blocked', note = left(sqlerrm, 1000), handled_at = now(), handled_by = auth.uid()
    where id = r.id;
    return 'blocked: ' || sqlerrm;
  end;
  update account_deletion_requests set status = 'done', note = '', handled_at = now(), handled_by = auth.uid()
  where id = r.id;
  return 'done';
end;
$$;

-- Super Admin: close a request without deleting (for example the user asked by mail to keep it)
create or replace function public.admin_close_account_deletion(p_request uuid, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'not allowed'; end if;
  update account_deletion_requests set status = 'cancelled', note = left(coalesce(p_note, ''), 1000), handled_at = now(), handled_by = auth.uid()
  where id = p_request and status in ('pending', 'blocked');
end;
$$;

revoke all on function public.request_account_deletion(text), public.cancel_account_deletion(),
  public.admin_delete_account(uuid), public.admin_close_account_deletion(uuid, text) from public, anon;
grant execute on function public.request_account_deletion(text), public.cancel_account_deletion(),
  public.admin_delete_account(uuid), public.admin_close_account_deletion(uuid, text) to authenticated;

commit;
