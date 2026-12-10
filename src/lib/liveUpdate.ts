/**
 * Live updates in the store app: new screens arrive without a store release.
 * https://iplays.io/live/manifest.json names the newest web bundle (built on every production
 * deploy by scripts/build-live-bundle.mjs). When it differs from the running one and this store
 * app is new enough (minNative), the bundle downloads in the background and is applied the next
 * time the app goes to the background, so the screen never reloads under the user's finger.
 * Safety: the plugin returns to the previous bundle by itself if a new one does not start
 * (notifyAppReady not called within appReadyTimeout). Native changes (permissions, push, icon,
 * new plugins) still need a store release: raise minNative in native-compat.json for those.
 */
import { App } from '@capacitor/app';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { PUBLIC_SITE } from './native';

const RUNNING = (import.meta.env.VITE_BUNDLE_VERSION as string | undefined) ?? 'dev';
const MIN_GAP_MS = 10 * 60 * 1000;
let lastCheck = 0;
let busy = false;

interface Manifest { version: string; url?: string; checksum?: string; minNative?: string }

/** '1.10' > '1.9' */
function atLeast(have: string, need: string): boolean {
  const a = have.split('.').map((n) => parseInt(n, 10) || 0);
  const b = need.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
}

async function check() {
  if (busy || Date.now() - lastCheck < MIN_GAP_MS) return;
  busy = true;
  lastCheck = Date.now();
  try {
    const res = await fetch(`${PUBLIC_SITE}live/manifest.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const m = (await res.json()) as Manifest;
    if (!m?.version) return;
    // kill switch: every app goes back to the screens it was installed with
    if (m.version === 'builtin') {
      const cur = await CapacitorUpdater.current();
      if (cur.bundle.id !== 'builtin') await CapacitorUpdater.reset({ toLastSuccessful: false });
      return;
    }
    if (m.version === RUNNING || !m.url) return;
    const info = await App.getInfo();
    if (m.minNative && !atLeast(info.version, m.minNative)) return; // needs a store update first
    const { bundles } = await CapacitorUpdater.list();
    const have = bundles.find((b) => b.version === m.version && b.status !== 'error');
    const bundle = have ?? (await CapacitorUpdater.download({ url: new URL(m.url, PUBLIC_SITE).href, version: m.version, checksum: m.checksum }));
    await CapacitorUpdater.next({ id: bundle.id }); // applied when the app next goes to the background
  } catch {
    // offline or a bad download: try again later; the running screens stay as they are
  } finally {
    busy = false;
  }
}

export async function initLiveUpdates() {
  // this bundle started fine: keep it (otherwise the plugin rolls back to the previous one)
  await CapacitorUpdater.notifyAppReady().catch(() => undefined);
  void check();
  void App.addListener('appStateChange', ({ isActive }) => { if (isActive) void check(); });
}
