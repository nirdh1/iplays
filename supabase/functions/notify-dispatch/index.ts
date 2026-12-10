// iplays — notification dispatcher (Supabase Edge Function, Deno).
//
// Takes due rows from notification_outbox (claim_notifications), sends Web Push
// to each of the user's devices and marks each row sent, or failed with a
// retry and backoff (complete_notification). Respects push_mode (off by default).
// Run it every minute with pg_cron (see docs/ifa-games-sync.md).
//
// Secrets (Supabase → Edge Functions → Secrets), never in the app:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
//   DISPATCH_SECRET (random, the same value the pg_cron job sends as Bearer; optional)
//   SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Store app (optional; without them only Web Push is sent; see docs/app-stores/PUSH.md):
//   FCM_SERVICE_ACCOUNT   Firebase service account JSON (Android phones)
//   APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID (io.iplays.app), APNS_PRODUCTION ('1' for
//   App Store / TestFlight builds; empty for builds run from Xcode)   (iPhones)
// The service role key stays inside this function; the web app never uses it.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';
import { SignJWT, importPKCS8 } from 'npm:jose@5.9.6';

// secrets pasted from a clipboard often carry a trailing newline or spaces: ignore them
const env = (name: string) => (Deno.env.get(name) ?? '').trim();
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false },
});
// a bad or missing VAPID secret answers 500 with the reason, instead of crashing the worker
let vapidError = '';
try {
  webpush.setVapidDetails(env('VAPID_SUBJECT'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
} catch (e) {
  vapidError = `VAPID secrets: ${(e as Error).message}`;
}

// ---- store app: Firebase Cloud Messaging (Android) and APNs (iPhone) ----------------------
type Outcome = 'ok' | 'gone' | 'error';
interface Msg { title: string; body: string; url: string; tag: string }

let fcmCache: { token: string; exp: number } | null = null;
const fcmAccount = (() => {
  try { return env('FCM_SERVICE_ACCOUNT') ? JSON.parse(env('FCM_SERVICE_ACCOUNT')) as { client_email: string; private_key: string; project_id: string } : null; }
  catch { return null; }
})();

async function fcmAccessToken(): Promise<string> {
  if (fcmCache && fcmCache.exp > Date.now() + 60_000) return fcmCache.token;
  const key = await importPKCS8(fcmAccount!.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(fcmAccount!.client_email).setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt().setExpirationTime('55m').sign(key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`fcm auth ${res.status} ${j.error ?? ''}`);
  fcmCache = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3000) * 1000 };
  return fcmCache.token;
}

async function sendFcm(token: string, m: Msg): Promise<[Outcome, string]> {
  if (!fcmAccount) return ['error', 'FCM_SERVICE_ACCOUNT not set'];
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${fcmAccount.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await fcmAccessToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: {
      token,
      notification: { title: m.title, body: m.body },
      data: { url: m.url, tag: m.tag },
      android: { priority: 'high', ttl: '21600s', notification: { tag: m.tag } },
    } }),
  });
  if (res.ok) return ['ok', ''];
  const text = await res.text();
  // the app was removed or the token rotated: forget it
  if (res.status === 404 || text.includes('UNREGISTERED')) return ['gone', text.slice(0, 200)];
  return ['error', `fcm ${res.status} ${text.slice(0, 200)}`];
}

let apnsCache: { jwt: string; at: number } | null = null;
async function apnsJwt(): Promise<string> {
  if (apnsCache && Date.now() - apnsCache.at < 40 * 60_000) return apnsCache.jwt;
  const pem = env('APNS_KEY_P8').replace(/\\n/g, '\n');
  const key = await importPKCS8(pem, 'ES256');
  const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: env('APNS_KEY_ID') })
    .setIssuer(env('APNS_TEAM_ID')).setIssuedAt().sign(key);
  apnsCache = { jwt, at: Date.now() };
  return jwt;
}

async function sendApns(token: string, m: Msg): Promise<[Outcome, string]> {
  if (!env('APNS_KEY_P8') || !env('APNS_KEY_ID') || !env('APNS_TEAM_ID')) return ['error', 'APNS secrets not set'];
  const host = env('APNS_PRODUCTION') === '1' ? 'api.push.apple.com' : 'api.sandbox.push.apple.com';
  const res = await fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt()}`,
      'apns-topic': env('APNS_BUNDLE_ID') || 'io.iplays.app',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 6 * 3600),
      'apns-collapse-id': m.tag.slice(0, 64),
    },
    body: JSON.stringify({ aps: { alert: { title: m.title, body: m.body }, sound: 'default' }, url: m.url, tag: m.tag }),
  });
  if (res.ok) return ['ok', ''];
  const text = await res.text();
  if (res.status === 410 || text.includes('BadDeviceToken') || text.includes('Unregistered')) return ['gone', text.slice(0, 200)];
  return ['error', `apns ${res.status} ${text.slice(0, 200)}`];
}

interface Job {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  attempts: number;
}

Deno.serve(async (req) => {
  // only the scheduler (or an admin with the service key) may run it
  const auth = req.headers.get('Authorization') ?? '';
  // DISPATCH_SECRET: a random string kept both here (function secret) and in the database vault
  // for the scheduler. Simpler than the service role key, whose format differs between projects.
  const token = auth.trim().replace(/^Bearer\s+/i, '');
  const allowed = [env('DISPATCH_SECRET'), env('SUPABASE_SERVICE_ROLE_KEY')].filter(Boolean);
  if (!token || !allowed.includes(token)) {
    return new Response('forbidden', { status: 403 });
  }
  if (vapidError) return Response.json({ error: vapidError }, { status: 500 });

  const { data: jobs, error } = await db.rpc('claim_notifications', { p_limit: 100 });
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const job of (jobs ?? []) as Job[]) {
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', job.user_id);
    // store-app phones (table exists after 20261208200000_app_store_readiness.sql; before it: none)
    const { data: phones } = await db.from('native_push_tokens').select('id, token, platform').eq('user_id', job.user_id);
    if ((!subs || subs.length === 0) && (!phones || phones.length === 0)) {
      // no device: the row stays readable in the app's inbox; nothing to retry
      await db.rpc('complete_notification', { p_id: job.id, p_ok: true, p_error: 'no device' });
      continue;
    }
    const payload = JSON.stringify({ title: job.title, body: job.body, url: job.url, tag: job.id });
    let delivered = false;
    let lastError = '';
    for (const p of phones ?? []) {
      try {
        const msg = { title: job.title, body: job.body, url: job.url, tag: job.id };
        const [outcome, err] = p.platform === 'ios' ? await sendApns(p.token, msg) : await sendFcm(p.token, msg);
        if (outcome === 'ok') delivered = true;
        else lastError = err;
        if (outcome === 'gone') await db.from('native_push_tokens').delete().eq('id', p.id);
      } catch (e) {
        lastError = (e as Error).message;
      }
    }
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
        delivered = true;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        lastError = `${status ?? ''} ${(e as Error).message}`.trim();
        // the device unsubscribed: forget it
        if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
      }
    }
    await db.rpc('complete_notification', { p_id: job.id, p_ok: delivered, p_error: delivered ? null : lastError });
    if (delivered) sent += 1;
    else failed += 1;
  }
  return Response.json({ claimed: jobs?.length ?? 0, sent, failed });
});
