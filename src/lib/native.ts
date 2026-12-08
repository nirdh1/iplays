/**
 * The app inside the Google Play / App Store shell (Capacitor). The same web code runs in both;
 * these helpers cover the few places where the native shell differs from the browser:
 * - links we share or put in emails must point at the public site, not the app's local origin;
 * - the "add to home screen" prompt and Web Push are browser-only (the store app uses native push).
 */
import { Capacitor } from '@capacitor/core';

/** The public site. Share links and email links always use it inside the store app. */
export const PUBLIC_SITE = ((import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.trim() || 'https://iplays.io/').replace(/\/?$/, '/');

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();
export const nativePlatform = (): 'ios' | 'android' | 'web' => Capacitor.getPlatform() as 'ios' | 'android' | 'web';

/** Base address for links that leave the device (share, invite, email redirect). */
export function siteBase(): string {
  return isNativeApp() ? PUBLIC_SITE : `${window.location.origin}${window.location.pathname}`;
}
