import { SportCards } from '../../components/SportCards';
import { isCoachSport } from '../../lib/coachSports';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { StaffCard } from './Staff';
import { PublicPageCard } from './PublicPage';
import { PriceListCard } from './PriceList';
import {
  addAvailability, applyCoupon, availability, myPlan, planLocked, LAUNCH_FREE, type MyPlan, deleteAvailability, friendly, money, updateBusiness,
  type Availability, type Business,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';
import { textDir } from '../../i18n/format';

const minutes = [30, 45, 60, 75, 90, 120];

/** The coach's own details and defaults: name, sport, phone, price, place and length of a session. */
export function CoachSettings({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [f, setF] = useState({
    name: business.name,
    sport: business.sport,
    phone: business.phone ?? '',
    bio: business.bio ?? '',
    venue: business.default_venue ?? '',
    minutes: business.default_minutes ?? 60,
    cancelHours: business.cancel_hours ?? 24,
    lateCharge: business.late_cancel_charge ?? true,
    selfBooking: business.self_booking ?? false,
    remindHours: business.remind_hours ?? 24,
    bit: business.pay_bit_phone ?? '',
    paybox: business.pay_paybox_url ?? '',
    cash: business.pay_cash ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setMsg('');
    setF((o) => ({ ...o, [k]: k === 'minutes' ? Number(e.target.value) : e.target.value }));
  };

  return (
    <div className="st-cols">
      <div>
        <section className="st-card">
          <h2>{tx('studio.coach.Settings.0')}</h2>
          <form className="st-form" onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            if (!f.name.trim()) return setError(tx('studio.coach.Settings.1'));
            const bit = f.bit.trim();
            const paybox = f.paybox.trim();
            if (bit && !/^[0-9+\- ]{9,20}$/.test(bit)) return setError(tx('studio.coach.Settings.2'));
            if (paybox && !/^https:\/\/\S{4,290}$/.test(paybox)) return setError(tx('studio.coach.Settings.3'));
            setBusy(true);
            try {
              const b = await updateBusiness(business.id, {
                name: f.name.trim(), sport: f.sport, phone: f.phone.trim(), bio: f.bio.trim(),
                default_venue: f.venue.trim(), default_minutes: f.minutes,
                cancel_hours: f.cancelHours, late_cancel_charge: f.lateCharge, self_booking: f.selfBooking,
                ...(business.remind_hours !== undefined ? { remind_hours: f.remindHours } : {}),
                ...(business.pay_cash !== undefined ? { pay_bit_phone: bit, pay_paybox_url: paybox, pay_cash: f.cash } : {}),
              });
              onSaved(b);
              setMsg(tx('studio.coach.Settings.4'));
            } catch (x) {
              setError(friendly(x));
            } finally {
              setBusy(false);
            }
          }}>
            <label>{tx('studio.coach.Settings.5')}<input maxLength={120} value={f.name} onChange={set('name')} /></label>
            <div style={{ display: 'grid', gap: 6 }}>
              <b style={{ fontSize: 14 }}>{tx('studio.coach.Settings.6')}</b>
              <SportCards value={isCoachSport(f.sport) ? f.sport : null} onChange={(v) => setF((o) => ({ ...o, sport: v }))} />
              <span className="st-mut">{tx('studio.coach.Settings.7')}</span>
            </div>
            <div className="st-grid2">
              <label>{tx('studio.coach.Settings.8')}<input dir="ltr" type="tel" inputMode="tel" maxLength={30} placeholder="050-0000000" value={f.phone} onChange={set('phone')} /></label>
            </div>
            <label>{tx('studio.coach.Settings.9')}<textarea rows={3} maxLength={600} placeholder={tx('studio.coach.Settings.10')} value={f.bio} onChange={set('bio')} /></label>

            <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Settings.11')}</h2>
            <label>{tx('studio.coach.Settings.12')}<select value={f.minutes} onChange={set('minutes')}>{minutes.map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.Settings.13')}</option>)}</select></label>
            <span className="st-mut">{tx('studio.coach.Settings.14')}</span>
            <label>{tx('studio.coach.Settings.15')}<input maxLength={250} placeholder={tx('studio.coach.Settings.16')} value={f.venue} onChange={set('venue')} /></label>

            <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Settings.17')}</h2>
            <label>{tx('studio.coach.Settings.18')}<select value={f.cancelHours} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, cancelHours: Number(e.target.value) })); }}>
              {[0, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h === 0 ? tx('studio.coach.Settings.19') : tx('studio.coach.Settings.20', { v0: h })}</option>)}
            </select></label>
            {f.cancelHours > 0 && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
                <input type="checkbox" checked={f.lateCharge} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, lateCharge: e.target.checked })); }} style={{ width: 20, height: 20 }} />
                {tx('studio.coach.Settings.21')}
              </label>
            )}
            <span className="st-mut">{tx('studio.coach.Settings.22')}</span>

            {business.remind_hours !== undefined && (
              <>
                <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Settings.23')}</h2>
                <label>{tx('studio.coach.Settings.24')}<select value={f.remindHours} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, remindHours: Number(e.target.value) })); }}>
                  {[0, 2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h === 0 ? tx('studio.coach.Settings.25') : h === 24 ? tx('studio.coach.Settings.26') : tx('studio.coach.Settings.27', { v0: h })}</option>)}
                </select></label>
              </>
            )}

            {business.pay_cash !== undefined && (
              <>
                <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Settings.28')}</h2>
                <span className="st-mut">{tx('studio.coach.Settings.29')}</span>
                <div className="st-grid2">
                  <label>{tx('studio.coach.Settings.30')}<input dir="ltr" type="tel" inputMode="tel" maxLength={20} placeholder="050-0000000" value={f.bit} onChange={set('bit')} /></label>
                  <label>{tx('studio.coach.Settings.31')}<input dir="ltr" type="text" inputMode="url" maxLength={300} placeholder="https://payboxapp.page.link/…" value={f.paybox} onChange={set('paybox')} /></label>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
                  <input type="checkbox" checked={f.cash} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, cash: e.target.checked })); }} style={{ width: 20, height: 20 }} />
                  {tx('studio.coach.Settings.32')}
                </label>
              </>
            )}

            <h2 style={{ margin: '8px 0 0' }}>{tx('studio.coach.Settings.33')}</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
              <input type="checkbox" checked={f.selfBooking} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, selfBooking: e.target.checked })); }} style={{ width: 20, height: 20 }} />
              {tx('studio.coach.Settings.34')}
            </label>
            <ErrorLine text={error} />
            <div className="st-actions">
              <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Settings.35') : tx('studio.coach.Settings.36')}</button>
              {msg && <span className="st-tag sky"><Icon name="check" size={14} /> {msg}</span>}
            </div>
          </form>
        </section>
      </div>
      <div>
        <PlanCard business={business} />
        <PriceListCard business={business} onSaved={onSaved} />
        <PublicPageCard business={business} />
        <StaffCard business={business} />
        <FreeHours business={business} />
        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <b>{tx('studio.coach.Settings.37')}</b>
          <span className="st-mut">{tx('studio.coach.Settings.38')}</span>
          <span className="st-mut">{tx('studio.coach.Settings.39')}</span>
          <span className="st-mut">{tx('studio.coach.Settings.40')}</span>
          <span className="st-mut">{tx('studio.coach.Settings.41')}</span>
        </section>
      </div>
    </div>
  );
}

/** The coach's iPlays plan (user 2026-12-09: during the free launch no list price is shown to coaches): the free trial (or a full coupon), the monthly price after it, and a place for a coupon. Nothing is charged. */
function PlanCard({ business }: { business: Business }) {
  const [plan, setPlan] = useState<MyPlan | null | undefined>(undefined);
  useEffect(() => { myPlan(business.id).then(setPlan).catch(() => setPlan(null)); }, [business.id]);
  if (!plan) return null; // loading, or before the plan SQL runs: no card
  if (LAUNCH_FREE) return (
    <section className="st-card" aria-label={tx('studio.coach.Settings.42')} style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.Settings.43')}</h2>
        <b className="st-num" style={{ fontSize: 24 }}>{tx('studio.coach.Settings.44')}</b>
      </div>
      <span className="st-mut">{tx('studio.coach.Settings.45')}</span>
    </section>
  );
  return (
    <section className="st-card" aria-label={tx('studio.coach.Settings.42')} style={{ display: 'grid', gap: 10 }}>
      <PlanPrice plan={plan} title={tx('studio.coach.Settings.43')} />
      {plan.status === 'trial' && plan.trial_ends_at && (
        <span><span className="st-tag gold">{tx('studio.coach.Settings.46')}{' '}{endDay(plan.trial_ends_at)}{' '}{tx('studio.coach.Settings.47')}{' '}{plan.days_left}{' '}{tx('studio.coach.Settings.48')}</span></span>
      )}
      {plan.coupon && <span><span className="st-tag gold">{tx('studio.coach.Settings.49')}{' '}{plan.coupon.toUpperCase()}{plan.percent_off > 0 ? tx('studio.coach.Settings.50', { v0: plan.percent_off }) : plan.trial_days ? tx('studio.coach.Settings.51', { v0: plan.trial_days }) : ''}</span></span>}
      {!plan.coupon && plan.status && <CouponForm business={business} onPlan={setPlan} />}
      <span className="st-mut">{tx('studio.coach.Settings.52')}</span>
    </section>
  );
}

const endDay = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'long' });

function CouponForm({ business, onPlan, autoFocus, needsFree }: { business: Business; onPlan: (p: MyPlan) => void; autoFocus?: boolean; needsFree?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const apply = async () => {
    setError(''); setBusy(true);
    try {
      const p = await applyCoupon(business.id, code);
      if (needsFree && planLocked(p)) setError(p.status ? tx('studio.coach.Settings.53') : tx('studio.coach.Settings.54'));
      onPlan(p);
    } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <form className="st-form" style={{ display: 'flex', gap: 8, alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); if (code.trim() && !busy) void apply(); }}>
        <label style={{ flex: 1 }}>{tx('studio.coach.Settings.55')}
          <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" autoCapitalize="none" autoComplete="off" maxLength={32} placeholder={tx('studio.coach.Settings.56')} autoFocus={autoFocus} />
        </label>
        <button className="st-btn" disabled={busy || !code.trim()}>{busy ? tx('studio.coach.Settings.57') : needsFree ? tx('studio.coach.Settings.58') : tx('studio.coach.Settings.59')}</button>
      </form>
      <ErrorLine text={error} />
    </>
  );
}

function PlanPrice({ plan, title }: { plan: MyPlan; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
      <h2 style={{ margin: 0, flex: 1 }}>{title}</h2>
      {plan.percent_off > 0 && <s className="st-mut"><bdi dir="ltr">{money(plan.monthly_price)}</bdi></s>}
      <b className="st-num" style={{ fontSize: 24 }}><bdi dir="ltr">{money(plan.net_price)}</bdi></b>
      <span className="st-mut">{tx('studio.coach.Settings.60')}</span>
    </div>
  );
}

/**
 * The coach app is closed when the free trial has ended (or, before the trial SQL runs, without a full coupon).
 * Parents and players are never locked, the coach's data is kept, and nothing is charged.
 */
export function CoachLocked({ business, plan, onPlan, onMenu }: { business: Business; plan: MyPlan; onPlan: (p: MyPlan) => void; onMenu: () => void }) {
  const ended = plan.status === 'expired';
  return (
    <div className="st" dir={textDir()} role="main">
      <div className="st-flow" style={{ gap: 14, paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)' }}>
        <h1 style={{ margin: 0 }}>{ended ? tx('studio.coach.Settings.61') : tx('studio.coach.Settings.62')}</h1>
        <p className="st-mut" style={{ margin: 0 }}>{ended
          ? tx('studio.coach.Settings.63')
          : tx('studio.coach.Settings.64')}</p>
        <section className="st-card" aria-label={tx('studio.coach.Settings.65')} style={{ display: 'grid', gap: 12 }}>
          <PlanPrice plan={plan} title={business.name} />
          <CouponForm business={business} onPlan={onPlan} autoFocus needsFree />
          <span className="st-mut">{tx('studio.coach.Settings.66')}</span>
        </section>
        <a className="st-btn plain" href="#studio/feedback">{ended ? tx('studio.coach.Settings.67') : tx('studio.coach.Settings.68')}</a>
        <button type="button" className="st-btn plain" onClick={onMenu}>{tx('studio.coach.Settings.69')}</button>
      </div>
    </div>
  );
}

const days = [tx('studio.coach.Settings.70'), tx('studio.coach.Settings.71'), tx('studio.coach.Settings.72'), tx('studio.coach.Settings.73'), tx('studio.coach.Settings.74'), tx('studio.coach.Settings.75'), tx('studio.coach.Settings.76')];
const hhmm = (t: string) => t.slice(0, 5);

/** The coach's weekly free hours, cut into slots that trainees can book (when self booking is on). */
function FreeHours({ business }: { business: Business }) {
  const [list, setList] = useState<Availability[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ days: [0] as number[], from: '16:00', to: '19:00', slot: business.default_minutes ?? 60, venue: business.default_venue ?? '', price: business.default_price != null ? String(business.default_price) : '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => { availability(business.id).then(setList).catch(() => setList([])); }, [business.id]);
  useEffect(load, [load]);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.Settings.77')}</h2>
      {!business.self_booking && <span className="st-tag amber" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{tx('studio.coach.Settings.78')}</span>}
      {!list ? null : list.length === 0 ? <span className="st-mut">{tx('studio.coach.Settings.79')}</span> : list.map((a) => (
        <div key={a.id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{tx('studio.coach.Settings.80')}{' '}{days[a.weekday]} · <bdi dir="ltr">{hhmm(a.start_time)}–{hhmm(a.end_time)}</bdi></b>
            <span className="st-mut">{a.slot_minutes}{' '}{tx('studio.coach.Settings.81')}{a.venue ? ` · ${a.venue}` : ''}{a.price != null ? ` · ${money(Number(a.price))}` : ''}</span>
          </span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={async () => { await deleteAvailability(a.id).catch(() => undefined); load(); }}>{tx('studio.coach.Settings.82')}</button>
        </div>
      ))}
      {adding ? (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
          if (!f.days.length) return setError(tx('studio.coach.Settings.83'));
          if (f.to <= f.from) return setError(tx('studio.coach.Settings.84'));
          if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError(tx('studio.coach.Settings.85'));
          setBusy(true);
          setError('');
          try {
            for (const d of f.days) {
              await addAvailability(business.id, { weekday: d, start_time: f.from, end_time: f.to, slot_minutes: f.slot, venue: f.venue.trim(), price });
            }
            setAdding(false);
            load();
          } catch (x) {
            setError(friendly(x));
          } finally {
            setBusy(false);
          }
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {days.map((d, i) => (
              <button key={d} type="button" className={f.days.includes(i) ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.days.includes(i)}
                onClick={() => setF((o) => ({ ...o, days: o.days.includes(i) ? o.days.filter((x) => x !== i) : [...o.days, i] }))}>{tx('studio.coach.Settings.80')}{' '}{d}</button>
            ))}
          </div>
          <div className="st-grid2">
            <label>{tx('studio.coach.Settings.86')}<input type="time" value={f.from} onChange={(e) => setF((o) => ({ ...o, from: e.target.value }))} /></label>
            <label>{tx('studio.coach.Settings.87')}<input type="time" value={f.to} onChange={(e) => setF((o) => ({ ...o, to: e.target.value }))} /></label>
          </div>
          <div className="st-grid2">
            <label>{tx('studio.coach.Settings.88')}<select value={f.slot} onChange={(e) => setF((o) => ({ ...o, slot: Number(e.target.value) }))}>{[30, 45, 60, 75, 90].map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.Settings.13')}</option>)}</select></label>
            <label>{tx('studio.coach.Settings.89')}<input inputMode="decimal" value={f.price} onChange={(e) => setF((o) => ({ ...o, price: e.target.value }))} /></label>
          </div>
          <label>{tx('studio.coach.Settings.90')}<input maxLength={250} value={f.venue} onChange={(e) => setF((o) => ({ ...o, venue: e.target.value }))} /></label>
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Settings.35') : tx('studio.coach.Settings.91')}</button>
            <button type="button" className="st-btn plain" onClick={() => setAdding(false)}>{tx('studio.coach.Settings.92')}</button>
          </div>
        </form>
      ) : (
        <button type="button" className="st-btn line" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{' '}{tx('studio.coach.Settings.93')}</button>
      )}
      <small className="st-mut">{tx('studio.coach.Settings.94')}</small>
    </section>
  );
}
