begin;
drop function if exists public.studio_business_cards(uuid);
notify pgrst, 'reload schema';
commit;
