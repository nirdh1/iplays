import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import {
  friendly, staffInvite, staffLink, staffList, staffRemove, staffRevokeInvite,
  type Business, type StaffInvite, type StaffMember,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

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
  const text = tx('studio.coach.Staff.0', { v0: business.name, v1: link });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.coach.Staff.1')}>
      <b style={{ fontSize: 17 }}>{tx('studio.coach.Staff.1')}</b>
      <span className="st-mut">{tx('studio.coach.Staff.2')}</span>
      {data === undefined ? <Loading /> : (
        <>
          {data.staff.length === 0 && <span className="st-mut">{tx('studio.coach.Staff.3')}</span>}
          {data.staff.map((m) => (
            <div key={m.user_id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="grow" style={{ display: 'grid' }}>
                <b>{m.name}</b>
                <small className="st-mut">{m.sessions_ahead ? tx('studio.coach.Staff.4', { v0: m.sessions_ahead }) : tx('studio.coach.Staff.5')}</small>
              </span>
              {ask === m.user_id ? (
                <>
                  <button type="button" className="st-btn" style={{ background: 'var(--st-red)', minHeight: 36 }} disabled={busy}
                    onClick={() => run(() => staffRemove(business.id, m.user_id), tx('studio.coach.Staff.6', { v0: m.name }))}>{tx('studio.coach.Staff.7')}</button>
                  <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAsk(null)}>{tx('studio.coach.Staff.8')}</button>
                </>
              ) : (
                <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAsk(m.user_id)}>{tx('studio.coach.Staff.9')}</button>
              )}
            </div>
          ))}
          {!link ? (
            <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} disabled={busy}
              onClick={() => run(async () => { setLink(staffLink(await staffInvite(business.id))); setCopied(false); })}>
              <Icon name="plus" size={16} />{' '}{tx('studio.coach.Staff.10')}
            </button>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              <span className="st-mut">{tx('studio.coach.Staff.11')}</span>
              <div className="st-actions" style={{ flexWrap: 'wrap' }}>
                <a className="st-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} />{' '}{tx('studio.coach.Staff.12')}</a>
                <button type="button" className="st-btn line" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}>{copied ? tx('studio.coach.Staff.13') : tx('studio.coach.Staff.14')}</button>
                <button type="button" className="st-btn plain" onClick={() => setLink('')}>{tx('studio.coach.Staff.15')}</button>
              </div>
            </div>
          )}
          {data.invites.length > 0 && (
            <div style={{ display: 'grid', gap: 4 }}>
              <small className="st-mut">{data.invites.length === 1 ? tx('studio.coach.Staff.16') : tx('studio.coach.Staff.17', { v0: data.invites.length })}</small>
              {data.invites.map((i) => (
                <div key={i.token} className="st-row" style={{ alignItems: 'center' }}>
                  <small className="grow st-mut">{tx('studio.coach.Staff.18')}{' '}{new Date(i.created_at).toLocaleDateString(intlLocale())}{' '}{tx('studio.coach.Staff.19')}{' '}{new Date(i.expires_at).toLocaleDateString(intlLocale())}</small>
                  <button type="button" className="st-btn plain" style={{ minHeight: 32 }} disabled={busy} onClick={() => run(() => staffRevokeInvite(i.token), tx('studio.coach.Staff.20'))}>{tx('studio.coach.Staff.21')}</button>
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
