# Studio reminders and messages

Migration: `supabase/migrations/20261202220000_studio_messages.sql` (rollback in `supabase/rollback/`).

## What works right after the SQL runs

- **Bell** in the coach and family studio header: every studio notification (rides, waitlist,
  fixed sessions, cancellations, reminders, coach messages). Opening it marks all as read.
- **Reminder before a session**: the coach picks in Settings how long before (off, 2, 6, 12,
  24 or 48 hours; default 24). When a family member opens the app, their due reminders are
  added to the bell (`studio_my_reminders`). One reminder per person and session.
- **Coach reminder button** on a coming session (calendar → session): send in the app to the
  booked families (at most once per 30 minutes), or open WhatsApp with the same text.
- **Messages**: `#studio/coach/messages` (from the dashboard or a trainee's card) to all
  trainees, a group or one trainee. Families see them on the home screen and in
  `#studio/family/messages`, and can answer the coach on WhatsApp.

## Reminders without opening the app (push) — NOT set up

That needs three production changes, each only with the owner's approval:
1. VAPID keys + `VITE_VAPID_PUBLIC_KEY` on the web app, secrets on Supabase.
2. Deploy `supabase/functions/notify-dispatch`.
3. Enable `pg_cron` and schedule both the dispatcher and:

```sql
select cron.schedule('studio-reminders', '*/10 * * * *', $$ select public.studio_queue_all_reminders() $$);
```
