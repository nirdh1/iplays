import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../auth/AuthContext';
import { studioDemo, supabase } from '../lib/supabase';
import { Icon } from './Icon';
import { tx } from '../i18n';

const POLL_MS = 30_000;
const SHOW_MS = 12_000;

interface Row { id: string; title: string; body: string; url: string; created_at: string }

/**
 * A short pop-up when a new notification arrives while the app is open (the bell only showed a number,
 * so a club waiting for approval could go unnoticed). It reads the same rows as the bell
 * (notification_outbox, own rows only by RLS) and never marks them read: the bell still lists them.
 * Fires the 'iplays:inbox' window event so the bell badge and the admin banner refresh at once.
 */
export function InboxToast() {
  const signedIn = !!useAuth().session;
  const [toast, setToast] = useState<{ row: Row; more: number } | null>(null);
  const [hold, setHold] = useState(false);
  const since = useRef<string | null>(null);

  useEffect(() => {
    if (!signedIn || !supabase || studioDemo) return;
    const db = supabase;
    let alive = true;
    since.current = null;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      if (since.current === null) {
        // first look: remember the newest row, show nothing (older ones are in the bell)
        const { data } = await db.from('notification_outbox').select('created_at').order('created_at', { ascending: false }).limit(1);
        if (!alive) return;
        since.current = (data?.[0] as { created_at: string } | undefined)?.created_at ?? new Date(0).toISOString();
        return;
      }
      const { data, error } = await db
        .from('notification_outbox')
        .select('id, title, body, url, created_at')
        .is('read_at', null)
        .gt('created_at', since.current)
        .order('created_at', { ascending: false })
        .limit(10);
      if (!alive || error || !data?.length) return;
      const rows = data as Row[];
      since.current = rows[0].created_at;
      setToast({ row: rows[0], more: rows.length - 1 });
      window.dispatchEvent(new Event('iplays:inbox'));
    };
    void check();
    const t = window.setInterval(() => void check(), POLL_MS);
    const onVisible = () => void check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn]);

  // hide after a while, unless the pointer or keyboard focus is on it
  useEffect(() => {
    if (!toast || hold) return;
    const t = window.setTimeout(() => setToast(null), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [toast, hold]);

  if (!toast) return null;
  const { row, more } = toast;
  const open = () => {
    setToast(null);
    if (row.url) window.location.hash = row.url.replace(/^#/, '');
  };
  return createPortal(
    <div
      className="ip-toast"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
    >
      <button type="button" className="ip-toast-main" onClick={open}>
        <span className="ip-toast-ic" aria-hidden="true"><Icon name="bell" size={18} /></span>
        <span className="ip-toast-text">
          <b>{row.title}</b>
          {row.body && <span>{row.body}</span>}
          {more > 0 && <small>{tx('inboxToast.more', { count: more })}</small>}
        </span>
      </button>
      <button type="button" className="ip-toast-x" onClick={() => setToast(null)} aria-label={tx('inboxToast.close')}>
        <Icon name="close" size={18} />
      </button>
    </div>,
    document.body,
  );
}
