-- Removes the invite preview. The app falls back to coaching_invite_name.
begin;
drop function if exists public.studio_invite_preview(uuid);
commit;
notify pgrst, 'reload schema';
