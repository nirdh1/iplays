import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { isPlatformAdmin } from '../lib/ifaApi';
import { pendingClubs } from '../lib/clubApi';
import { supabase } from '../lib/supabase';
import { tx } from '../i18n';

/** What is waiting for the platform admin, from admin_attention() (counts only). */
interface Waiting { kind: 'clubs' | 'team_claims' | 'deletions' | 'feedback'; count: number; href: string }

const TARGETS: Record<Waiting['kind'], string> = {
  clubs: '#clubrequests',
  team_claims: '#family',
  deletions: '#studio/admin/deletions',
  feedback: '#adminfeedback',
};

async function loadWaiting(): Promise<{ items: Waiting[]; clubName?: string }> {
  const { data, error } = await supabase!.rpc('admin_attention');
  if (error) {
    // before the admin-attention SQL runs: clubs only, as before
    const rows = await pendingClubs();
    return { items: rows.length ? [{ kind: 'clubs', count: rows.length, href: TARGETS.clubs }] : [], clubName: rows.length === 1 ? rows[0].name : undefined };
  }
  const d = (data ?? {}) as Record<string, number>;
  const items = (Object.keys(TARGETS) as Waiting['kind'][])
    .map((kind) => ({ kind, count: Number(d[kind] ?? 0), href: TARGETS[kind] }))
    .filter((w) => w.count > 0);
  return { items };
}

function label(w: Waiting): string {
  return tx(`adminAttention.${w.kind}`, { count: w.count });
}

/**
 * Super Admin only: a banner on every screen while something waits for them (clubs to approve,
 * coaches asking to manage a team that has no club admin, account deletion requests, new feedback).
 * It cannot be dismissed; each line goes away once it is handled.
 */
export function AdminPendingBanner({ dark }: { dark?: boolean }) {
  const signedIn = !!useAuth().session;
  const [items, setItems] = useState<Waiting[]>([]);
  const [clubName, setClubName] = useState<string | undefined>();
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    if (!signedIn || !supabase) return;
    let alive = true;
    let admin: boolean | null = null;
    const load = async () => {
      if (admin === null) admin = await isPlatformAdmin().catch(() => false);
      if (!admin) return;
      const res = await loadWaiting().catch(() => null);
      if (alive && res) {
        setItems(res.items);
        setClubName(res.clubName);
      }
    };
    void load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void load(), 60000);
    const onFocus = () => void load();
    const onHash = () => { setHash(window.location.hash); void load(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('iplays:inbox', onFocus);
    return () => {
      alive = false;
      window.clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('iplays:inbox', onFocus);
    };
  }, [signedIn]);

  // hide a line while its own screen is open
  const shown = items.filter((w) => !hash.startsWith(w.href));
  if (!shown.length) return null;
  const cls = dark ? 'ip-admin-alert ip-admin-alert--dark' : 'ip-admin-alert';

  if (shown.length === 1) {
    const w = shown[0];
    const text = w.kind === 'clubs' && clubName
      ? tx('components.AdminPendingBanner.0', { v0: clubName })
      : label(w);
    return (
      <a href={w.href} role="status" className={cls}>
        <b>{text}</b>
        <span>{tx('components.AdminPendingBanner.2')}</span>
      </a>
    );
  }
  const total = shown.reduce((n, w) => n + w.count, 0);
  return (
    <nav className={`${cls} ip-admin-alert--many`} aria-label={tx('adminAttention.title', { count: total })}>
      <b role="status">{tx('adminAttention.title', { count: total })}</b>
      <ul>
        {shown.map((w) => (
          <li key={w.kind}><a href={w.href}>{label(w)}</a></li>
        ))}
      </ul>
    </nav>
  );
}
