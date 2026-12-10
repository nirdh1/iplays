/**
 * Super Admin: account deletion requests (#studio/admin/deletions). "מחיקה סופית" deletes the
 * login and everything that cascades from it; when the account still owns records that must
 * not vanish silently (a coaching business, consents), the server refuses and shows the reason.
 */
import { useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { adminCloseDeletion, adminDeleteAccount, allDeletionRequests, type DeletionRequest } from '../../lib/accountDeletion';

const statusLabel: Record<DeletionRequest['status'], string> = {
  pending: 'מחכה', blocked: 'נעצר', done: 'נמחק', cancelled: 'בוטל',
};
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString('he-IL') : '');
const daysLeft = (s: string) => 30 - Math.floor((Date.now() - new Date(s).getTime()) / 86400000);

export function AdminDeletions() {
  const [rows, setRows] = useState<DeletionRequest[] | 'not-ready' | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = () => allDeletionRequests().then(setRows).catch(() => setError('הטעינה נכשלה'));
  useEffect(() => { void load(); }, []);

  const remove = async (r: DeletionRequest) => {
    if (!window.confirm(`למחוק לצמיתות את החשבון ${r.email}? אי אפשר לבטל.`)) return;
    setBusy(r.id); setError('');
    try {
      const res = await adminDeleteAccount(r.id);
      if (res.startsWith('blocked')) setError('המחיקה נעצרה: לחשבון יש רשומות שצריך לטפל בהן קודם (למשל עסק אימונים). הפרטים בשורה.');
      await load();
    } catch { setError('המחיקה נכשלה'); } finally { setBusy(''); }
  };
  const close = async (r: DeletionRequest) => {
    const note = window.prompt('סגירה בלי מחיקה. הערה (למשל: המשתמש ביקש להשאיר):', '') ?? null;
    if (note === null) return;
    setBusy(r.id);
    try { await adminCloseDeletion(r.id, note); await load(); } catch { setError('הסגירה נכשלה'); } finally { setBusy(''); }
  };

  if (rows === null) return error ? <ErrorLine text={error} /> : <Loading />;
  if (rows === 'not-ready') return <Empty>קובץ ה-SQL של מחיקת חשבונות עוד לא הורץ ב-Supabase.</Empty>;
  const open = rows.filter((r) => r.status === 'pending' || r.status === 'blocked');
  const closed = rows.filter((r) => r.status === 'done' || r.status === 'cancelled');
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <ErrorLine text={error} />
      <div className="st-sec"><h2>בקשות פתוחות ({open.length})</h2></div>
      {!open.length && <Empty>אין בקשות פתוחות.</Empty>}
      {open.map((r) => (
        <div key={r.id} className="st-card" style={{ display: 'grid', gap: 6 }}>
          <b>{r.email || 'ללא מייל'}</b>
          <span className="st-k">ביקש ב-{day(r.requested_at)} · {statusLabel[r.status]} · {daysLeft(r.requested_at) >= 0 ? `נשארו ${daysLeft(r.requested_at)} ימים` : `באיחור של ${-daysLeft(r.requested_at)} ימים`}</span>
          {r.reason && <span>סיבה: {r.reason}</span>}
          {r.note && <span className="st-k">הערה: {r.note}</span>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="st-btn" disabled={!!busy} onClick={() => void remove(r)}>מחיקה סופית</button>
            <button type="button" className="st-btn line" disabled={!!busy} onClick={() => void close(r)}>סגירה בלי מחיקה</button>
          </div>
        </div>
      ))}
      {!!closed.length && <div className="st-sec"><h2>טופלו</h2></div>}
      {closed.map((r) => (
        <div key={r.id} className="st-card">
          <b>{r.email || 'ללא מייל'}</b> <span className="st-k">· {statusLabel[r.status]} ב-{day(r.handled_at)}{r.note ? ` · ${r.note}` : ''}</span>
        </div>
      ))}
    </div>
  );
}
