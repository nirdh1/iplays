import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { friendly, requestRide, rideDirLabel, sessionRides, takeRide, withdrawRide, type RideDir, type RideNeed } from '../data';
import { tx } from '../../i18n';

const waPhone = (p: string) => {
  const d = p.replace(/[^\d]/g, '');
  return d.startsWith('0') ? `972${d.slice(1)}` : d;
};
function PhoneLinks({ phone }: { phone: string | null }) {
  if (!phone) return null;
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <a className="st-btn line" style={{ minHeight: 34, padding: '0 10px' }} href={`tel:${phone}`} aria-label={tx('studio.family.Rides.0')}><Icon name="phone" size={15} /></a>
      <a className="st-btn line" style={{ minHeight: 34, padding: '0 10px' }} href={`https://wa.me/${waPhone(phone)}`} target="_blank" rel="noopener noreferrer" aria-label={tx('studio.family.Rides.1')}><Icon name="whatsapp" size={15} /></a>
    </span>
  );
}

/** Rides to and from one session, between the families booked to it. */
export function SessionRides({ sessionId, kids }: { sessionId: string; kids: { player_id: string; first_name: string }[] }) {
  const [list, setList] = useState<RideNeed[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    sessionRides(sessionId).then(setList).catch(() => setList([]));
  }, [sessionId]);
  useEffect(load, [load]);
  const act = async (f: () => Promise<unknown>) => {
    setError('');
    try { await f(); load(); } catch (e) { setError(friendly(e)); }
  };
  if (!list) return <Loading />;
  const mine = list.filter((n) => n.mine);
  const others = list.filter((n) => !n.mine);
  const free = kids.filter((k) => !mine.some((n) => n.player_id === k.player_id));
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {mine.map((n) => (
        <div key={n.id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="grow" style={{ display: 'grid', gap: 2 }}>
            <b>{n.first_name} · {rideDirLabel[n.direction]} · {n.area}</b>
            <span className="st-mut">{n.taken ? tx('studio.family.Rides.2', { v0: n.driver_name }) : tx('studio.family.Rides.3')}{n.address ? ` · ${n.address}` : ''}</span>
          </span>
          {n.taken ? <PhoneLinks phone={n.driver_phone} /> : <span className="st-tag amber">{tx('studio.family.Rides.4')}</span>}
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => act(() => withdrawRide(n.id))}>{tx('studio.family.Rides.5')}</button>
        </div>
      ))}
      {others.length > 0 && <b style={{ fontSize: 14 }}>{tx('studio.family.Rides.6')}</b>}
      {others.map((n) => (
        <div key={n.id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="grow" style={{ display: 'grid', gap: 2 }}>
            <b>{n.first_name} · {rideDirLabel[n.direction]}</b>
            <span className="st-mut">{n.area}{n.taken_by_me && n.address ? ` · ${n.address}` : ''}{n.note ? ` · ${n.note}` : ''}</span>
          </span>
          {n.taken_by_me ? (
            <>
              <PhoneLinks phone={n.asker_phone} />
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => act(() => takeRide(n.id, false))}>{tx('studio.family.Rides.7')}</button>
            </>
          ) : n.taken ? (
            <span className="st-tag sky">{tx('studio.family.Rides.8')}</span>
          ) : (
            <button type="button" className="st-btn line" style={{ minHeight: 34, whiteSpace: 'nowrap' }} onClick={() => act(() => takeRide(n.id, true))}><Icon name="car" size={15} />{' '}{tx('studio.family.Rides.9')}</button>
          )}
        </div>
      ))}
      {list.length === 0 && <span className="st-mut">{tx('studio.family.Rides.10')}</span>}
      {asking ? (
        <AskForm first={kids.find((k) => k.player_id === asking)?.first_name ?? ''} onCancel={() => setAsking(null)}
          onSave={async (dir, area, address, note) => { await requestRide(sessionId, asking, dir, area, address, note); setAsking(null); load(); }} />
      ) : free.length > 0 && (
        <div className="st-actions" style={{ flexWrap: 'wrap' }}>
          {free.map((k) => (
            <button key={k.player_id} type="button" className="st-btn line" onClick={() => setAsking(k.player_id)}>
              <Icon name="car" size={16} /> {free.length > 1 || kids.length > 1 ? tx('studio.family.Rides.11', { v0: k.first_name }) : tx('studio.family.Rides.12')}
            </button>
          ))}
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  );
}

function AskForm({ first, onCancel, onSave }: {
  first: string; onCancel: () => void; onSave: (dir: RideDir, area: string, address: string, note: string) => Promise<void>;
}) {
  const [dir, setDir] = useState<RideDir>('both');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      if (!area.trim()) return setError(tx('studio.family.Rides.13'));
      setBusy(true);
      setError('');
      try { await onSave(dir, area.trim(), address.trim(), note.trim()); } catch (x) { setError(friendly(x)); setBusy(false); }
    }}>
      <b>{tx('studio.family.Rides.14')}{first}</b>
      <div className="st-seg">
        {(['to', 'from', 'both'] as RideDir[]).map((d) => (
          <button key={d} type="button" className={dir === d ? 'on' : ''} aria-pressed={dir === d} onClick={() => setDir(d)}>{rideDirLabel[d]}</button>
        ))}
      </div>
      <label>{tx('studio.family.Rides.15')}<input maxLength={60} autoFocus placeholder={tx('studio.family.Rides.16')} value={area} onChange={(e) => setArea(e.target.value)} /></label>
      <label>{tx('studio.family.Rides.17')}<input maxLength={120} placeholder={tx('studio.family.Rides.18')} value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <span className="st-mut">{tx('studio.family.Rides.19')}</span>
      <label>{tx('studio.family.Rides.20')}<input maxLength={200} placeholder={tx('studio.family.Rides.21')} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.Rides.22') : tx('studio.family.Rides.23')}</button>
        <button type="button" className="st-btn plain" onClick={onCancel}>{tx('studio.family.Rides.24')}</button>
      </div>
    </form>
  );
}
