-- Rollback of the 100 coach-library exercises. Removes only the system exercises with the stable ids,
-- and only while not professionally approved. Copies coaches made keep working (copied_from becomes null).
begin;
delete from public.exercises where scope = 'iplays' and coach_library and review_status = 'pending_review'
  and id::text like 'c0ac4000-0000-4000-a000-0000000_00__';
commit;
