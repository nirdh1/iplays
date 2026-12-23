import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import {
  friendly, staffInvite, staffLink, staffList, staffRemove, staffRevokeInvite,
  type Business, type StaffInvite, type StaffMember,
} from '../data';
import { intlLocale } from '../../i18n/format';

/**
 * The club's coaching staff (the owner's settings): invite a coach by link, see the staff and
 * how many coming sessions each runs, remove a coach. A staff coach sees only the sessions
 * assigned to them and their players, never prices or payments.
 */
export function StaffCard({ business }: { business: Business }) {
  const [data, setData] = useState<{ staff: StaffMember[]; invites: StaffInvite[] } | null | undefined>(undefined);
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => { staffList(business.id).then(setData).catch(() => setData(null)); }, [business.id]);
  useEffect(load, [load]);
  // before the SQL runs there is no staff function: no card
  if (data === null) return null;
  const run = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError('');
    try { await f(); if (done) setMsg(done); load(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); setAsk(null); }
  };
  const text = `הוזמנת להצטרף לצוות המאמנים של ${business.name} ב-iPlays: ${link}`;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label="צוות מאמנים">
      <b style={{ fontSize: 17 }}>צוות מאמנים</b>
      <span className="st-mut">מאמן בצוות רואה רק את האימונים שתשבץ אותו אליהם ואת השחקנים שנרשמו אליהם. הוא לא רואה מחירים, תשלומים או שחקנים אחרים.</span>
      {data === undefined ? <Loading /> : (
        <>
          {data.staff.length === 0 && <span className="st-mut">עוד אין מאמנים בצוות.</span>}
          {data.staff.map((m) => (
            <div key={m.user_id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="grow" style={{ display: 'grid' }}>
                <b>{m.name}</b>
                <small className="st-mut">{m.sessions_ahead ? `${m.sessions_ahead} אימונים קרובים` : 'אין אימונים קרובים'}</small>
              </span>
              {ask === m.user_id ? (
                <>
                  <button type="button" className="st-btn" style={{ background: 'var(--st-red)', minHeight: 36 }} disabled={busy}
                    onClick={() => run(() => staffRemove(business.id, m.user_id), `${m.name} הוסר. האימונים שלו חזרו אליך`)}>להסיר?</button>
                  <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAsk(null)}>חזרה</button>
                </>
              ) : (
                <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAsk(m.user_id)}>הסרה מהצוות</button>
              )}
            </div>
          ))}
          {!link ? (
            <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} disabled={busy}
              onClick={() => run(async () => { setLink(staffLink(await staffInvite(business.id))); setCopied(false); })}>
              <Icon name="plus" size={16} /> הזמנת מאמן
            </button>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              <span className="st-mut">שלחו את הקישור למאמן. הוא תקף לשבועיים ולמאמן אחד.</span>
              <div className="st-actions" style={{ flexWrap: 'wrap' }}>
                <a className="st-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} /> שליחה בוואטסאפ</a>
                <button type="button" className="st-btn line" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}>{copied ? 'הקישור הועתק' : 'העתקת קישור'}</button>
                <button type="button" className="st-btn plain" onClick={() => setLink('')}>סגירה</button>
              </div>
            </div>
          )}
          {data.invites.length > 0 && (
            <div style={{ display: 'grid', gap: 4 }}>
              <small className="st-mut">{data.invites.length === 1 ? 'קישור אחד פתוח' : `${data.invites.length} קישורים פתוחים`}</small>
              {data.invites.map((i) => (
                <div key={i.token} className="st-row" style={{ alignItems: 'center' }}>
                  <small className="grow st-mut">נוצר {new Date(i.created_at).toLocaleDateString(intlLocale())} · בתוקף עד {new Date(i.expires_at).toLocaleDateString(intlLocale())}</small>
                  <button type="button" className="st-btn plain" style={{ minHeight: 32 }} disabled={busy} onClick={() => run(() => staffRevokeInvite(i.token), 'הקישור בוטל')}>ביטול קישור</button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {msg && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </section>
  );
}
