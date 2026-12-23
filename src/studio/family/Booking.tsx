import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { bookSlot, familyPolicies, familySlots, fmtTime, friendly, money, type OpenSession, type Policy, type Slot } from '../data';
import { venueText } from '../venue';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

let policiesP: Promise<Policy[]> | null = null;
/** Each coach's cancellation policy, loaded once per page. */
export function usePolicies() {
  const [list, setList] = useState<Policy[]>([]);
  useEffect(() => {
    policiesP = policiesP ?? familyPolicies().catch(() => []);
    policiesP.then(setList);
  }, []);
  return list;
}

/** The warning to show before cancelling, or null when cancelling now is free. */
export function lateText(s: OpenSession, policies: Policy[]) {
  const p = policies.find((x) => x.business_name === s.business_name);
  if (!p || !p.late_cancel_charge || p.cancel_hours <= 0) return null;
  const left = new Date(s.starts_at).getTime() - Date.now();
  if (left <= 0 || left >= p.cancel_hours * 3600000) return null;
  return tx('studio.family.Booking.0', { v0: p.cancel_hours });
}

/** Free times a child can book with their coaches (when the coach turned self booking on). */
export function SlotPicker({ playerId, firstName, onBooked }: { playerId: string; firstName: string; onBooked: () => void }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [day, setDay] = useState('');
  const [pick, setPick] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const load = () => familySlots(playerId, 14).then(setSlots).catch(() => setSlots([]));
  useEffect(() => { familySlots(playerId, 14).then(setSlots).catch(() => setSlots([])); }, [playerId]);
  const byDay = useMemo(() => {
    const m = new Map<string, Slot[]>();
    (slots ?? []).forEach((x) => { const k = new Date(x.starts_at).toDateString(); m.set(k, [...(m.get(k) ?? []), x]); });
    return m;
  }, [slots]);
  if (!slots || slots.length === 0) return null;
  const days = [...byDay.keys()];
  const cur = day && byDay.has(day) ? day : days[0];
  const coaches = new Set(slots.map((x) => x.business_name));
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.family.Booking.1')}</h2>
        {done && <span className="st-tag sky"><Icon name="check" size={14} /> {done}</span>}
      </div>
      <span className="st-mut">{tx('studio.family.Booking.2')}{coaches.size === 1 ? ` · ${[...coaches][0]}` : ''}{tx('studio.family.Booking.3')}</span>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }} role="tablist" aria-label={tx('studio.family.Booking.4')}>
        {days.map((k) => {
          const d = new Date(k);
          return (
            <button key={k} type="button" role="tab" aria-selected={k === cur} className={k === cur ? 'st-toggle on' : 'st-toggle'} style={{ flex: 'none', display: 'grid', justifyItems: 'center', minWidth: 58 }}
              onClick={() => { setDay(k); setPick(null); }}>
              <small>{d.toLocaleDateString(intlLocale(), { weekday: 'short' })}</small><b className="st-num">{d.getDate()}.{d.getMonth() + 1}</b>
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(byDay.get(cur) ?? []).map((x) => (
          <button key={x.business_id + x.starts_at} type="button" className={pick?.starts_at === x.starts_at && pick.business_id === x.business_id ? 'st-toggle on' : 'st-toggle'}
            onClick={() => { setPick(x); setError(''); setDone(''); }}><bdi dir="ltr" className="st-num">{fmtTime(x.starts_at)}</bdi></button>
        ))}
      </div>
      {pick && (
        <div style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
          <b>{new Date(pick.starts_at).toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'numeric' })} · <bdi dir="ltr">{fmtTime(pick.starts_at)}–{fmtTime(pick.ends_at)}</bdi></b>
          <span className="st-mut">{[coaches.size > 1 ? pick.business_name : '', venueText(pick.venue), pick.price != null ? money(Number(pick.price)) : ''].filter(Boolean).join(' · ') || tx('studio.family.Booking.5')}</span>
          <button type="button" className="st-btn" disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await bookSlot(playerId, pick.business_id, pick.starts_at);
              setDone(tx('studio.family.Booking.6', { v0: firstName }));
              setPick(null);
              load();
              onBooked();
            } catch (e) {
              setError(friendly(e));
              load();
            } finally {
              setBusy(false);
            }
          }}>{busy ? tx('studio.family.Booking.7') : tx('studio.family.Booking.8', { v0: firstName })}</button>
        </div>
      )}
      <ErrorLine text={error} />
    </section>
  );
}
