-- iplays security — close two database functions that anyone could call (found 2026-12-06).
--
-- Rollback: supabase/rollback/20261206190000_security_close_anon_rpcs.down.sql
-- Changes permissions and one permission check only. No row is changed or deleted.
--
-- Why: earlier migrations ran `revoke ... from public`, but Supabase also grants EXECUTE
-- directly to the roles anon and authenticated, so those grants stayed. As a result:
--   1. match_write_field(): an internal helper with no permission check. Anyone, even signed
--      out, could change a match's time, venue, status or score given its id.
--   2. ifa_roster_propose_core() and propose_ifa_roster(): the check let a caller with no
--      user through (meant for the SQL editor), and a signed-out API caller has no user
--      either. Anyone could queue fake IFA roster changes and notify team staff.
-- After this migration the app still works the same: match_write_field is only called from
-- set_match_override / release_match_override / resolve_match_conflict (security definer,
-- which check permissions), and ifa_roster_propose_core only from propose_ifa_roster and
-- agent_propose_ifa_roster (key-checked). The SQL editor still runs both as before.

begin;

-- 1. internal helpers: nobody calls them through the API
revoke all on function public.match_write_field(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.ifa_roster_propose_core(jsonb) from public, anon, authenticated;

-- 2. propose_ifa_roster: platform admin through the app, or the SQL editor (no API session)
revoke all on function public.propose_ifa_roster(jsonb) from public, anon;
grant execute on function public.propose_ifa_roster(jsonb) to authenticated;

create or replace function public.propose_ifa_roster(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  -- an API call (PostgREST connects as "authenticator") must come from a platform admin;
  -- a call with no API session (SQL editor, service jobs) is allowed as before
  if not is_platform_admin() and (auth.uid() is not null or session_user = 'authenticator') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return ifa_roster_propose_core(p);
end;
$$;

commit;
