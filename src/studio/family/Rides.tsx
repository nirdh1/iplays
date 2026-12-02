import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { friendly, requestRide, rideDirLabel, sessionRides, takeRide, withdrawRide, type RideDir, type RideNeed } from '../data';

const waPhone = (p: string) => {
  const d = p.replace(/[^\d]/g, '');
  return d.startsWith('0') ? `972${d.slice(1)}` : d;
};
function PhoneLinks({ phone }: { phone: string | null }) {
  if (!phone) return null;
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <a className="st-btn line" style={{ minHeight: 34, padding: '0 10px' }} href={`tel:${phone}`} aria-label="חיוג"><Icon name="phone" size={15} /></a>
      <a className="st-btn line" style={{ minHeight: 34, padding: '0 10px' }} href={`https://wa.me/${waPhone(phone)}`} target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ"><Icon name="whatsapp" size={15} /></a>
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
            <span className="st-mut">{n.taken ? `${n.driver_name} ייקח` : 'מחכה שמישהו ייקח'}{n.address ? ` · ${n.address}` : ''}</span>
          </span>
          {n.taken ? <PhoneLinks phone={n.driver_phone} /> : <span className="st-tag amber">מחכה</span>}
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => act(() => withdrawRide(n.id))}>ביטול הבקשה</button>
        </div>
      ))}
      {others.length > 0 && <b style={{ fontSize: 14 }}>מי עוד צריך טרמפ</b>}
      {others.map((n) => (
        <div key={n.id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="grow" style={{ display: 'grid', gap: 2 }}>
            <b>{n.first_name} · {rideDirLabel[n.direction]}</b>
            <span className="st-mut">{n.area}{n.taken_by_me && n.address ? ` · ${n.address}` : ''}{n.note ? ` · ${n.note}` : ''}</span>
          </span>
          {n.taken_by_me ? (
            <>
              <PhoneLinks phone={n.asker_phone} />
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => act(() => takeRide(n.id, false))}>לא אוכל</button>
            </>
          ) : n.taken ? (
            <span className="st-tag sky">יש טרמפ</span>
          ) : (
            <button type="button" className="st-btn line" style={{ minHeight: 34, whiteSpace: 'nowrap' }} onClick={() => act(() => takeRide(n.id, true))}><Icon name="car" size={15} /> אני אקח</button>
          )}
        </div>
      ))}
      {list.length === 0 && <span className="st-mut">אין בקשות טרמפ לאימון הזה.</span>}
      {asking ? (
        <AskForm first={kids.find((k) => k.player_id === asking)?.first_name ?? ''} onCancel={() => setAsking(null)}
          onSave={async (dir, area, address, note) => { await requestRide(sessionId, asking, dir, area, address, note); setAsking(null); load(); }} />
      ) : free.length > 0 && (
        <div className="st-actions" style={{ flexWrap: 'wrap' }}>
          {free.map((k) => (
            <button key={k.player_id} type="button" className="st-btn line" onClick={() => setAsking(k.player_id)}>
              <Icon name="car" size={16} /> {free.length > 1 || kids.length > 1 ? `${k.first_name} צריך טרמפ` : 'צריך טרמפ'}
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
      if (!area.trim()) return setError('כתבו אזור מגורים, למשל שכונה או יישוב');
      setBusy(true);
      setError('');
      try { await onSave(dir, area.trim(), address.trim(), note.trim()); } catch (x) { setError(friendly(x)); setBusy(false); }
    }}>
      <b>טרמפ ל{first}</b>
      <div className="st-seg">
        {(['to', 'from', 'both'] as RideDir[]).map((d) => (
          <button key={d} type="button" className={dir === d ? 'on' : ''} aria-pressed={dir === d} onClick={() => setDir(d)}>{rideDirLabel[d]}</button>
        ))}
      </div>
      <label>אזור מגורים<input maxLength={60} autoFocus placeholder="רמת החייל" value={area} onChange={(e) => setArea(e.target.value)} /></label>
      <label>כתובת איסוף (לא חובה)<input maxLength={120} placeholder="רחוב ומספר" value={address} onChange={(e) => setAddress(e.target.value)} /></label>
      <span className="st-mut">ההורים באימון רואים רק את האזור. את הכתובת והטלפון שלך יראה רק מי שייקח.</span>
      <label>הערה (לא חובה)<input maxLength={200} placeholder="יוצאים ב-16:30" value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? 'שולח…' : 'בקשת טרמפ'}</button>
        <button type="button" className="st-btn plain" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  );
}
