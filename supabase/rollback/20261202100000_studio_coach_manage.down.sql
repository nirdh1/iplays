-- Rollback for 20261202100000_studio_coach_manage.sql.
-- Drops the new functions and grants and restores accept_coaching_invite. New columns stay
-- (they only hold the coach's own settings and prices). The trainee-details table is dropped
-- only while it is empty; children the coach added stay as they are.
begin;
drop function if exists public.studio_update_session(uuid, text, timestamptz, timestamptz, text, int, numeric);
drop function if exists public.studio_add_trainee(uuid, text, text, int);
drop function if exists public.studio_trainee_invite(uuid, uuid);
drop function if exists public.studio_invite_trainee(uuid);
drop function if exists public.studio_claim_trainee(uuid, boolean);
drop function if exists public.studio_trainee_has_family(uuid, uuid);
drop policy if exists ledger_owner_update on public.coaching_ledger;
revoke update on public.coaching_ledger from authenticated;
revoke update on public.coaching_businesses from authenticated;
grant update (name) on public.coaching_businesses to authenticated;
do $$ begin
  if to_regclass('public.coaching_trainee_details') is not null
     and not exists (select 1 from public.coaching_trainee_details) then
    drop table public.coaching_trainee_details;
  end if;
end $$;
create or replace function public.accept_coaching_invite(p_token uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses) then
    raise exception 'invalid invite';
  end if;
  if public.coaching_link_active(v_inv.business_id, p_player) then return; end if;
  insert into public.coaching_player_links (business_id, player_id, approved_by)
  values (v_inv.business_id, p_player, auth.uid())
  on conflict (business_id, player_id) do update
    set status = 'active', ended_at = null, ended_by = null, end_reason = '', approved_by = auth.uid();
  update public.coaching_invites set uses = uses + 1 where token = p_token;
end $$;
notify pgrst, 'reload schema';
commit;
