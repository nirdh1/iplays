-- Rollback for 20261203110000_studio_pay_reports.sql.
-- WARNING: drops the families' payment reports (pending ones are lost). Confirmed reports already
-- wrote their income row to coaching_ledger, which stays. The three pay_* columns stay (harmless).
begin;
drop function if exists public.studio_decide_payment(uuid, boolean, numeric);
drop function if exists public.studio_pay_reports(uuid);
drop function if exists public.studio_withdraw_payment(uuid);
drop function if exists public.studio_report_payment(uuid, uuid, numeric, text, text);
drop function if exists public.studio_family_pay_options(uuid);
drop table if exists public.coaching_pay_reports;
notify pgrst, 'reload schema';
commit;
