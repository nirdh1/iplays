/**
 * "Save iplays to your home screen" popup, mounted once for the whole app.
 * It pops up shortly after the page opens, with a bouncing arrow pointing at
 * the browser button to press:
 * - iPhone Safari: the share button in the bottom toolbar (arrow down).
 * - iPad Safari: the share button at the top right (arrow up).
 * - Android / Chrome with an install prompt: a real "install" button.
 * - Other browsers: the ⋮ menu at the top right (arrow up).
 * Hidden when the app already runs from the home screen. "Not now" snoozes it
 * for 3 days; installing hides it for good.
 */
import { focusMain } from '../lib/a11y';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { isNativeApp } from '../lib/native';
import { tx } from '../i18n';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const KEY = 'iplays.installHintClosed';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
const SHOW_DELAY_MS = 1500;

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
function setFlag(v: string) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignore */
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    setFlag('installed');
    listeners.forEach((l) => l());
  });
}

function isStandalone() {
  return (
    isNativeApp() ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Hidden for good after install; for 3 days after "not now". ('1' = closed by an older version: show again.) */
function isSnoozed() {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'installed') return true;
    const at = Number(v);
    return v !== null && v !== '1' && Number.isFinite(at) && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

type Platform = 'iphone' | 'ipad' | 'other';
function platform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/iPad/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)) return 'ipad';
  return 'other';
}

/** The iOS share glyph: a square with an arrow up. */
function ShareGlyph() {
  return (
    <svg className="ip-a2hs-glyph" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function InstallHint() {
  const [, force] = useState(0);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Publish the popup's height so the sign-in screen can make room for it instead of being
  // covered (theme: body:has(.ip-a2hs) .ip-auth gets this much extra padding).
  useLayoutEffect(() => {
    const el = root.current;
    const doc = document.documentElement;
    if (!el) return;
    const set = () => doc.style.setProperty('--ip-a2hs-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    set();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      doc.style.removeProperty('--ip-a2hs-h');
    };
  });
  useEffect(() => {
    // not inside the iPlays 2.0 Club OS preview (#os/...)
    if (isStandalone() || isSnoozed() || window.location.hash.startsWith('#os') || window.location.hash.startsWith('#studio') || /^#(terms|privacy|delete-account)$/.test(window.location.hash)) return;
    const l = () => force((n) => n + 1);
    listeners.add(l);
    const t = window.setTimeout(() => setOpen(true), SHOW_DELAY_MS);
    return () => {
      listeners.delete(l);
      window.clearTimeout(t);
    };
  }, []);

  if (!open || isStandalone() || isSnoozed() || /^#(studio|os|private-coach\/join\/|c\/)/.test(window.location.hash)) return null; // not over an invite or a coach's page

  const p = platform();
  // Where the arrow points: iPhone Safari's toolbar is at the bottom; iPad's share
  // button and other browsers' ⋮ menu are at the top right. Chrome's own install
  // dialog needs no arrow.
  const where: 'bottom' | 'top' | 'none' = deferred ? 'none' : p === 'iphone' ? 'bottom' : 'top';

  const snooze = () => {
    setFlag(String(Date.now()));
    setOpen(false);
    // the hint leaves the page: keep the keyboard on the screen, not lost at the end of it (WCAG 2.4.3)
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) focusMain(false); });
  };

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    if (outcome === 'accepted') setFlag('installed');
    setOpen(false);
  }

  return (
    <div ref={root} className={`ip-a2hs ip-a2hs--${where}`} role="dialog" aria-modal="false" aria-labelledby="ip-a2hs-title">
      {where !== 'none' && (
        <div className="ip-a2hs-arrow" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40">
            <path d="M12 4v15M5 12l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
      <div className="ip-a2hs-card">
        <button type="button" className="ip-a2hs-close" aria-label={tx('components.InstallHint.0')} onClick={snooze}>
          <Icon name="close" size={16} />
        </button>
        <div className="ip-a2hs-head">
          <img src="./apple-touch-icon.png" alt="" width={48} height={48} className="ip-a2hs-icon" />
          <div>
            <strong id="ip-a2hs-title">{tx('components.InstallHint.1')}</strong>
            <span>{tx('components.InstallHint.2')}</span>
          </div>
        </div>
        {deferred ? (
          <button type="button" className="ip-a2hs-install" onClick={() => void install()}>
            {tx('components.InstallHint.3')}
          </button>
        ) : p === 'other' ? (
          <ol className="ip-a2hs-steps">
            <li>
              {tx('components.InstallHint.4')}{' '}<b dir="ltr">⋮</b>{' '}{tx('components.InstallHint.5')}
            </li>
            <li>
              {tx('components.InstallHint.6')}{' '}<b>{tx('components.InstallHint.7')}</b>{' '}{tx('components.InstallHint.8')}{' '}<b>{tx('components.InstallHint.9')}</b>
            </li>
          </ol>
        ) : (
          <ol className="ip-a2hs-steps">
            <li>
              {tx('components.InstallHint.10')}{' '}<ShareGlyph /> {p === 'iphone' ? tx('components.InstallHint.11') : tx('components.InstallHint.5')}
              {p === 'iphone' && <small>{tx('components.InstallHint.12')}</small>}
            </li>
            <li>
              {tx('components.InstallHint.13')}{' '}<b>{tx('components.InstallHint.7')}</b>
            </li>
          </ol>
        )}
        <button type="button" className="ip-a2hs-later" onClick={snooze}>
          {tx('components.InstallHint.14')}
        </button>
      </div>
    </div>
  );
}
