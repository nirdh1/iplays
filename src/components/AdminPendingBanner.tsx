import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { isPlatformAdmin } from '../lib/ifaApi';
import { pendingClubs } from '../lib/clubApi';
import { tx } from '../i18n';

/**
 * Super Admin only: a banner that stays on every screen while clubs wait for approval.
 * It cannot be dismissed; it goes away once each club is approved or rejected (#clubrequests).
 */
export function AdminPendingBanner({ dark }: { dark?: boolean }) {
  const signedIn = !!useAuth().session;
  const [names, setNames] = useState<string[]>([]);
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    let admin: boolean | null = null;
    const load = async () => {
      if (admin === null) admin = await isPlatformAdmin().catch(() => false);
      if (!admin) return;
      const rows = await pendingClubs().catch(() => null);
      if (alive && rows) setNames(rows.map((r) => r.name));
    };
    void load();
    const t = window.setInterval(load, 120000);
    const onFocus = () => void load();
    const onHash = () => { setHash(window.location.hash); void load(); };
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHash);
    return () => { alive = false; window.clearInterval(t); window.removeEventListener('focus', onFocus); window.removeEventListener('hashchange', onHash); };
  }, [signedIn]);
  if (!names.length || hash.startsWith('#clubrequests')) return null;
  const text = names.length === 1 ? tx('components.AdminPendingBanner.0', { v0: names[0] }) : tx('components.AdminPendingBanner.1', { v0: names.length });
  return (
    <a href="#clubrequests" role="alert" className={dark ? 'ip-admin-alert ip-admin-alert--dark' : 'ip-admin-alert'}>
      <b>{text}</b>
      <span>{tx('components.AdminPendingBanner.2')}</span>
    </a>
  );
}
