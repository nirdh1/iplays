# Turning on phone notifications (Web Push)

Today every notification lands in the bell inside the app. These steps make the same
notifications pop up on the phone, even when the app is closed. The code is already in the app
(`src/lib/push.ts`, `public/sw.js`) and in Supabase (`notification_outbox`, `push_subscriptions`,
`claim_notifications`, `supabase/functions/notify-dispatch`). Nothing here deletes data.

Each step changes production, so do them one at a time, in this order. Until the last step,
nobody gets anything new.

iPhone: push works only after "Add to Home Screen" and opening iPlays from the icon (iOS 16.4+).

---

## Step 1. Create the keys (on your Mac, 1 minute)

Terminal:

```bash
cd ~ && openssl ecparam -genkey -name prime256v1 -noout -out iplays-vapid.pem
echo "PUBLIC:";  openssl ec -in iplays-vapid.pem -pubout -outform DER 2>/dev/null | tail -c 65 | base64 | tr '/+' '_-' | tr -d '=\n'; echo
echo "PRIVATE:"; openssl ec -in iplays-vapid.pem -outform DER 2>/dev/null | tail -c +8 | head -c 32 | base64 | tr '/+' '_-' | tr -d '=\n'; echo
```

(If you have Node: `npx web-push generate-vapid-keys` gives the same two keys.)

- PUBLIC is about 87 characters, PRIVATE about 43.
- The **private key is a secret**. Don't send it in a chat or an email. Keep it in the
  Keychain (for example under `iplays-vapid-private`), then delete the file:
  `rm ~/iplays-vapid.pem`.

## Step 2. Supabase secrets (2 minutes)

Supabase → project → **Edge Functions → Secrets** → add:

| Name | Value |
| --- | --- |
| `VAPID_PUBLIC_KEY` | PUBLIC from step 1 |
| `VAPID_PRIVATE_KEY` | PRIVATE from step 1 |
| `VAPID_SUBJECT` | `mailto:` followed by your email |
| `DISPATCH_SECRET` | a random string: `openssl rand -hex 32` (also goes into the Vault in step 5) |

Copy keys with `security find-generic-password -s <name> -w | tr -d '\n' | pbcopy`: without
`tr -d '\n'` a trailing newline is pasted and web-push rejects the key ("must be a URL safe Base 64").

## Step 3. Deploy the sending function (3 minutes)

Supabase → **Edge Functions → Deploy a new function → Via editor**:

1. Name: `notify-dispatch`
2. Delete the sample code and paste the whole file `supabase/functions/notify-dispatch/index.ts`
   from the repository (main branch).
3. In the function's settings, turn **Verify JWT** off. The function checks the service key
   itself and refuses anyone else.
4. Deploy.

## Step 4. The public key in the web app (3 minutes)

Vercel → project iplays → Settings → Environment Variables → add
`VITE_VAPID_PUBLIC_KEY` = PUBLIC (Production and Preview). Do the same on Render
(Environment). Then redeploy both. Only the public key goes here, never the private one.

## Step 5. Run the sender every minute (SQL Editor, 3 minutes)

First: Supabase → **Database → Extensions** → turn on `pg_cron` and `pg_net` (without pg_net the
job fails with `schema "net" does not exist`).

Then the SQL Editor. The first command keeps the scheduler's password in Supabase's Vault: the same value as
`DISPATCH_SECRET` from step 2 (the service_role key also works, but its format differs between
projects). Replace PASTE_HERE only, keep the quotes, then delete the saved snippet:

```sql
select vault.create_secret('PASTE_HERE', 'service_role_key');
-- check: len 64 for a hex secret
select length(decrypted_secret) from vault.decrypted_secrets where name = 'service_role_key';
```

```sql
-- sends whatever is waiting in the bell queue, every minute
select cron.schedule('notify-dispatch', '* * * * *', $$
  select net.http_post(
    url := 'https://niqgnexxkkiyxgccbrct.supabase.co/functions/v1/notify-dispatch',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')));
$$);

-- reminders before sessions, even when nobody opens the app
select cron.schedule('studio-reminders', '*/10 * * * *', $$ select public.studio_queue_all_reminders() $$);
```

## Step 6. Test on your phone only, then everyone

```sql
select public.set_push_mode('admins');   -- only platform admins (you) get push
```

1. On your phone open iPlays (iPhone: from the home-screen icon) → bell → **הפעלת התראות** → allow.
2. From a second account (or ask me), do something that notifies you, for example a coach
   message. Within a minute it should pop up on the phone.
3. Works? Turn it on for everyone:

```sql
select public.set_push_mode('all');
```

To stop at any time: `select public.set_push_mode('off');` (the bell keeps working).

## Check

```sql
select status, count(*) from public.notification_outbox where created_at > now() - interval '1 day' group by 1;
select * from cron.job_run_details order by start_time desc limit 5;
```

`sent` = delivered to a device, `skipped` with "no device" = that user did not turn on push
(they still see it in the bell), `failed` = look at `last_error`.
