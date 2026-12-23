/**
 * The studio bell: the user's notifications (session changes, rides, waitlist, reminders,
 * coach messages). Opening it queues the user's due session reminders first, so a reminder
 * is there even before a server scheduler runs.
 */
import { useCallback, useEffect, useState } from 'react';
import { ModalFrame } from '../components/ModalFrame';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../components/Icon';
import { ago, inbox, markInboxRead, queueMyReminders, unreadInbox, type InboxRow } from './data';
import { disablePush, enablePush, pushState, type PushState } from '../lib/push';
import { studioDemo } from '../lib/supabase';
import { tx } from '../i18n';

const POLL_MS = 60_000;
let remindersQueued = false;

function iconOf(kind: string): IconName {
  if (kind === 'coaching_reminder') return 'clock';
  if (kind === 'coaching_message' || kind === 'announcement') return 'chat';
  if (kind === 'payment' || kind === 'payment_reminder') return 'wallet';
  if (kind === 'admin_alert' || kind === 'team_claim') return 'user';
  return 'calendar';
}

export function Bell() {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InboxRow[] | null>(null);

  const refresh = useCallback(() => {
    void unreadInbox().then(setUnread).catch(() => undefined);
  }, []);
  useEffect(() => {
    const first = remindersQueued ? Promise.resolve() : queueMyReminders().catch(() => undefined);
    remindersQueued = true;
    void first.then(refresh);
    const t = window.setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    // a new notification popped up (InboxToast): refresh the badge now
    window.addEventListener('iplays:inbox', refresh);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('iplays:inbox', refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setItems(null);
    inbox()
      .then((list) => {
        if (!live) return;
        setItems(list);
        if (list.some((n) => !n.read_at)) void markInboxRead().then(() => setUnread(0)).catch(() => undefined);
      })
      .catch(() => live && setItems([]));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      live = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (n: InboxRow) => {
    setOpen(false);
    if (n.url) window.location.hash = n.url.replace(/^#/, '');
  };

  return (
    <>
      <button type="button" className="st-bell" onClick={() => setOpen(true)} aria-label={unread ? tx('studio.Bell.0', { v0: unread }) : tx('studio.Bell.1')}>
        <Icon name="bell" size={22} />
        {unread > 0 && <i aria-hidden="true">{unread > 9 ? '9+' : unread}</i>}
      </button>
      {open && createPortal(
        <ModalFrame label={tx('studio.Bell.1')} onClose={() => setOpen(false)}>
          <div className="sheet st-inbox" onClick={(e) => e.stopPropagation()}>
            <div className="head">
              <b>{tx('studio.Bell.1')}</b>
              <button type="button" className="x" onClick={() => setOpen(false)} aria-label={tx('studio.Bell.2')}><Icon name="close" size={20} /></button>
            </div>
            <PushRow />
            {items === null ? (
              <p className="st-mut" style={{ padding: 12 }}>{tx('studio.Bell.3')}</p>
            ) : items.length === 0 ? (
              <p className="st-mut" style={{ padding: 12 }}>{tx('studio.Bell.4')}</p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button type="button" className={n.read_at ? '' : 'new'} onClick={() => go(n)}>
                      <span className="ic"><Icon name={iconOf(n.kind)} size={18} /></span>
                      <span className="grow">
                        <b>{n.title}</b>
                        {n.body && <span>{n.body}</span>}
                        <small>{ago(n.created_at)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ModalFrame>,
        // the header has a backdrop filter, which would trap a fixed sheet inside it
        document.querySelector('.st') ?? document.body,
      )}
    </>
  );
}

/** Notifications on this phone (Web Push). Hidden until push is set up on the server. */
function PushRow() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!studioDemo) void pushState().then(setState).catch(() => undefined);
  }, []);
  if (!state || state === 'not-configured') return null;
  const text: Record<PushState, string> = {
    unsupported: tx('studio.Bell.5'),
    'not-configured': '',
    denied: tx('studio.Bell.6'),
    off: tx('studio.Bell.7'),
    on: tx('studio.Bell.8'),
  };
  return (
    <div className="st-row" style={{ alignItems: 'center', margin: '0 12px 8px', flexWrap: 'wrap' }}>
      <span className="grow st-mut" style={{ minWidth: 160 }}>{text[state]}</span>
      {(state === 'off' || state === 'on') && (
        <button type="button" className={state === 'on' ? 'st-btn plain' : 'st-btn'} style={{ minHeight: 34 }} disabled={busy}
          onClick={async () => {
            setBusy(true);
            try { setState(state === 'on' ? await disablePush() : await enablePush()); } catch { /* left as it was */ } finally { setBusy(false); }
          }}>{state === 'on' ? tx('studio.Bell.9') : tx('studio.Bell.10')}</button>
      )}
    </div>
  );
}
