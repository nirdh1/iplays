/**
 * Super Admin: account deletion requests (#studio/admin/deletions). "מחיקה סופית" deletes the
 * login and everything that cascades from it; when the account still owns records that must
 * not vanish silently (a coaching business, consents), the server refuses and shows the reason.
 */
import { useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { adminCloseDeletion, adminDeleteAccount, allDeletionRequests, type DeletionRequest } from '../../lib/accountDeletion';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const statusLabel: Record<DeletionRequest['status'], string> = {
  pending: tx('studio.admin.AdminDeletions.0'), blocked: tx('studio.admin.AdminDeletions.1'), done: tx('studio.admin.AdminDeletions.2'), cancelled: tx('studio.admin.AdminDeletions.3'),
};
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(intlLocale()) : '');
const daysLeft = (s: string) => 30 - Math.floor((Date.now() - new Date(s).getTime()) / 86400000);

export function AdminDeletions() {
  const [rows, setRows] = useState<DeletionRequest[] | 'not-ready' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => allDeletionRequests().then(setRows).catch(() => setError(tx('studio.admin.AdminDeletions.4')));
  useEffect(() => { void load(); }, []);

  const remove = async (r: DeletionRequest) => {
    if (!window.confirm(tx('studio.admin.AdminDeletions.5', { v0: r.email }))) return;
    setBusy(r.id); setError('');
    try {
      const res = await adminDeleteAccount(r.id);
      if (res.startsWith('blocked')) setError(tx('studio.admin.AdminDeletions.6'));
      await load();
    } catch { setError(tx('studio.admin.AdminDeletions.7')); } finally { setBusy(''); }
  };
  const close = async (r: DeletionRequest) => {
    const note = window.prompt(tx('studio.admin.AdminDeletions.8'), '') ?? null;
    if (note === null) return;
    setBusy(r.id);
    try { await adminCloseDeletion(r.id, note); await load(); } catch { setError(tx('studio.admin.AdminDeletions.9')); } finally { setBusy(''); }
  };

  if (rows === null) return error ? <ErrorLine text={error} /> : <Loading />;
  if (rows === 'not-ready') return <Empty>{tx('studio.admin.AdminDeletions.10')}</Empty>;
  const open = rows.filter((r) => r.status === 'pending' || r.status === 'blocked');
  const closed = rows.filter((r) => r.status === 'done' || r.status === 'cancelled');
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <ErrorLine text={error} />
      <div className="st-sec"><h2>{tx('studio.admin.AdminDeletions.11')}{open.length})</h2></div>
      {!open.length && <Empty>{tx('studio.admin.AdminDeletions.12')}</Empty>}
      {open.map((r) => (
        <div key={r.id} className="st-card" style={{ display: 'grid', gap: 6 }}>
          <b>{r.email || tx('studio.admin.AdminDeletions.13')}</b>
          <span className="st-k">{tx('studio.admin.AdminDeletions.14')}{day(r.requested_at)} · {statusLabel[r.status]} · {daysLeft(r.requested_at) >= 0 ? tx('studio.admin.AdminDeletions.15', { v0: daysLeft(r.requested_at) }) : tx('studio.admin.AdminDeletions.16', { v0: -daysLeft(r.requested_at) })}</span>
          {r.reason && <span>{tx('studio.admin.AdminDeletions.17')}{' '}{r.reason}</span>}
          {r.note && <span className="st-k">{tx('studio.admin.AdminDeletions.18')}{' '}{r.note}</span>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="st-btn" disabled={!!busy} onClick={() => void remove(r)}>{tx('studio.admin.AdminDeletions.19')}</button>
            <button type="button" className="st-btn line" disabled={!!busy} onClick={() => void close(r)}>{tx('studio.admin.AdminDeletions.20')}</button>
          </div>
        </div>
      ))}
      {!!closed.length && <div className="st-sec"><h2>{tx('studio.admin.AdminDeletions.21')}</h2></div>}
      {closed.map((r) => (
        <div key={r.id} className="st-card">
          <b>{r.email || tx('studio.admin.AdminDeletions.13')}</b> <span className="st-k">· {statusLabel[r.status]}{' '}{tx('studio.admin.AdminDeletions.22')}{day(r.handled_at)}{r.note ? ` · ${r.note}` : ''}</span>
        </div>
      ))}
    </div>
  );
}
