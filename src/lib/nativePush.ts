/**
 * Phone notifications inside the store app (Android / iPhone), through Firebase Cloud Messaging.
 * The device token is saved in native_push_tokens (own rows only, RLS); the same server queue
 * (notification_outbox -> notify-dispatch) sends to it next to Web Push. Tapping a notification
 * opens the screen in its url (an in-app #hash).
 */
import { PushNotifications, type Token } from '@capacitor/push-notifications';
import { supabase } from './supabase';
import { nativePlatform } from './native';
import type { PushState } from './push';

const KEY = 'iplays.nativePushToken';
/** On only in builds made after Firebase (Android) / APNs (iPhone) were set up: register() without them crashes Android. */
const READY = import.meta.env.VITE_NATIVE_PUSH === '1';
let listening = false;

async function saveToken(t: Token) {
  localStorage.setItem(KEY, t.value);
  await supabase?.rpc('save_native_push_token', { p_token: t.value, p_platform: nativePlatform() });
}

function listen() {
  if (listening) return;
  listening = true;
  void PushNotifications.addListener('registration', (t) => void saveToken(t).catch(() => undefined));
  void PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
    const url = String((a.notification.data as { url?: string } | undefined)?.url ?? '');
    if (url.startsWith('#')) window.location.hash = url;
  });
}

export async function nativePushState(): Promise<PushState> {
  if (!READY) return 'not-configured';
  const p = await PushNotifications.checkPermissions();
  if (p.receive === 'denied') return 'denied';
  return p.receive === 'granted' && localStorage.getItem(KEY) ? 'on' : 'off';
}

export async function enableNativePush(): Promise<PushState> {
  if (!READY || !supabase) return 'not-configured';
  listen();
  let p = await PushNotifications.checkPermissions();
  if (p.receive !== 'granted') p = await PushNotifications.requestPermissions();
  if (p.receive !== 'granted') return p.receive === 'denied' ? 'denied' : 'off';
  await PushNotifications.register();
  return 'on';
}

export async function disableNativePush(): Promise<PushState> {
  const token = localStorage.getItem(KEY);
  if (token) await supabase?.rpc('forget_native_push_token', { p_token: token });
  localStorage.removeItem(KEY);
  await PushNotifications.unregister().catch(() => undefined);
  return 'off';
}

/** On app start: listen for taps, and refresh the token when the user already turned push on. */
export async function initNativePush() {
  if (!READY) return;
  listen();
  const p = await PushNotifications.checkPermissions().catch(() => null);
  if (p?.receive === 'granted' && localStorage.getItem(KEY)) await PushNotifications.register().catch(() => undefined);
}
