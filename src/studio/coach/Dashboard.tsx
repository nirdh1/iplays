import { venueText } from '../venue';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Fill } from '../ui';
import { TrialInbox } from './PublicPage';
import {
  addDays, bookingsFor, fmtDay, fmtTime, sameDay, ledgerBetween, ledgerCategories, money, sessionsBetween,
  type Booking, type Business, type LedgerEntry, type Session,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

type Period = 30 | 90 | 365;
const periods: [Period, string][] = [[30, tx('studio.coach.Dashboard.0')], [90, tx('studio.coach.Dashboard.1')], [365, tx('studio.coach.Dashboard.2')]];

/** The coach's opening screen: how the business is doing, in one look. */
export function CoachDashboard({ business }: { business: Business }) {
  const [period, setPeriod] = useState<Period>(30);
  const [data, setData] = useState<{ sessions: Session[]; bookings: Booking[]; ledger: LedgerEntry[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null);
    const now = new Date();
    const from = addDays(now, -Math.max(period * 2, 186));
    (async () => {
      const [sessions, ledger] = await Promise.all([
        sessionsBetween(business.id, from, addDays(now, 14)),
        ledgerBetween(business.id, from, addDays(now, 1)).catch(() => [] as LedgerEntry[]),
      ]);
      const bookings = await bookingsFor(business.id, sessions.map((s) => s.id));
      if (live) setData({ sessions, bookings, ledger });
    })().catch(() => live && setError(tx('studio.coach.Dashboard.3')));
    return () => {
      live = false;
    };
  }, [business.id, period]);

  const m = useMemo(() => (data ? compute(data, period) : null), [data, period]);
  const next = data?.sessions.find((s) => s.status === 'scheduled' && new Date(s.ends_at) > new Date());

  return (
    <div className="st-cols">
      <div>
        <div className="st-seg" role="tablist" aria-label={tx('studio.coach.Dashboard.4')}>
          {periods.map(([p, l]) => (
            <button key={p} type="button" role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{l}</button>
          ))}
        </div>
        <ErrorLine text={error} />
        {next && (
          <a className="st-todo" href={`#studio/coach/live/${next.id}`} style={{ borderColor: 'rgba(138,92,255,.45)' }}>
            <span className="ic"><Icon name="bolt" size={22} /></span>
            <span className="grow"><b>{tx('studio.coach.Dashboard.5')}{' '}<span className="st-num" style={{ fontSize: 18 }}>{fmtTime(next.starts_at)}</span> {next.title}</b><span className="sub">{sameDay(new Date(next.starts_at), new Date()) ? tx('studio.coach.Dashboard.6') : fmtDay(next.starts_at)} · {venueText(next.venue)}</span></span>
            <Icon name="chevron" size={18} />
          </a>
        )}
        <a className="st-todo" href="#studio/coach/messages">
          <span className="ic sky"><Icon name="chat" size={22} /></span>
          <span className="grow"><b>{tx('studio.coach.Dashboard.7')}</b><span className="sub">{tx('studio.coach.Dashboard.8')}</span></span>
          <Icon name="chevron" size={18} />
        </a>
        <TrialInbox business={business} />
        {!m ? <Loading /> : (
          <>
            <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'grid', gap: 2 }}>
                  <small>{tx('studio.coach.Dashboard.9')}{' '}{periods.find(([p]) => p === period)![1]}{' '}{tx('studio.coach.Dashboard.10')}</small>
                  <b className="st-num" style={{ fontSize: 44, color: m.net < 0 ? 'var(--st-red)' : '#fff' }}>{money(m.net)}</b>
                </div>
                <Delta now={m.income} before={m.incomePrev} label={tx('studio.coach.Dashboard.11')} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div style={{ background: 'rgba(0,0,0,.25)', borderRadius: 14, padding: '10px 12px', display: 'grid', gap: 2 }}>
                  <span className="st-k" style={{ color: 'var(--st-sky)' }}>{tx('studio.coach.Dashboard.11')}</span>
                  <b className="st-num" style={{ fontSize: 24 }}>{money(m.income)}</b>
                </div>
                <div style={{ background: 'rgba(0,0,0,.25)', borderRadius: 14, padding: '10px 12px', display: 'grid', gap: 2 }}>
                  <span className="st-k" style={{ color: '#ff8f9a' }}>{tx('studio.coach.Dashboard.12')}</span>
                  <b className="st-num" style={{ fontSize: 24 }}>{money(m.expense)}</b>
                </div>
              </div>
              {m.ledgerEmpty && (
                <a className="st-btn line" href="#studio/coach/payments/new"><Icon name="plus" size={18} />{' '}{tx('studio.coach.Dashboard.13')}</a>
              )}
            </section>

            <div className="st-kpis">
              <Kpi label={tx('studio.coach.Dashboard.14')} value={String(m.held)} delta={<Delta now={m.held} before={m.heldPrev} />} />
              <Kpi label={tx('studio.coach.Dashboard.15')} value={String(m.active)} delta={<Delta now={m.active} before={m.activePrev} unit="" abs />} />
              <Kpi label={tx('studio.coach.Dashboard.16')} value={m.fresh ? `+${m.fresh}` : '0'} delta={<Delta now={m.fresh} before={m.freshPrev} unit="" abs />} />
            </div>
            <div className="st-kpis">
              <Kpi label={tx('studio.coach.Dashboard.17')} value={m.rate != null ? `${m.rate}%` : '–'} extra={m.rate != null && <Fill value={m.rate} max={100} />} />
              <Kpi label={tx('studio.coach.Dashboard.18')} value={m.held ? (m.attendances / m.held).toFixed(1) : '–'} sub={tx('studio.coach.Dashboard.19')} />
              <Kpi label={tx('studio.coach.Dashboard.20')} value={m.held && m.income ? money(m.income / m.held) : '–'} />
            </div>
          </>
        )}
      </div>
      <div>
        {m && (
          <>
            <section className="st-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h2 style={{ margin: 0 }}>{tx('studio.coach.Dashboard.21')}</h2>
                <Delta now={m.regs} before={m.regsPrev} label={tx('studio.coach.Dashboard.22')} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                <Mini value={String(m.regs)} label={tx('studio.coach.Dashboard.23')} />
                <Mini value={m.fill != null ? `${m.fill}%` : '–'} label={tx('studio.coach.Dashboard.24')} />
                <Mini value={String(m.upcoming)} label={tx('studio.coach.Dashboard.25')} />
              </div>
              {m.fill != null && <Fill value={m.fill} max={100} />}
              <RegBars weeks={m.regWeeks} />
              <span className="st-k">{tx('studio.coach.Dashboard.26')}{' '}{trendText(m.regWeeks)}</span>
            </section>
            <section className="st-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>{tx('studio.coach.Dashboard.27')}</h2>
                <span className="st-k" style={{ display: 'flex', gap: 10 }}><span style={{ color: 'var(--st-sky)' }}>{tx('studio.coach.Dashboard.28')}</span><span style={{ color: '#ff8f9a' }}>{tx('studio.coach.Dashboard.29')}</span></span>
              </div>
              <MonthBars months={m.months} />
            </section>
            <section className="st-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>{tx('studio.coach.Dashboard.30')}</h2>
                <a href="#studio/coach/payments/history" style={{ fontSize: 14, fontWeight: 700 }}>{tx('studio.coach.Dashboard.31')}</a>
              </div>
              {m.byCategory.length === 0 ? <span className="st-mut">{tx('studio.coach.Dashboard.32')}</span> : m.byCategory.map((c) => (
                <div key={c.label} style={{ display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{c.label}</span><b className="st-num" style={{ fontSize: 18 }}>{money(c.sum)}</b></div>
                  <Fill value={c.sum} max={m.expense} />
                </div>
              ))}
            </section>
            <section className="st-card" style={{ display: 'grid', gap: 10 }}>
              <h2 style={{ margin: 0 }}>{tx('studio.coach.Dashboard.33')}</h2>
              <WeekBars weeks={m.weeks} />
              <span className="st-k">{tx('studio.coach.Dashboard.34')}</span>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function Kpi({ label, value, delta, sub, extra }: { label: string; value: string; delta?: React.ReactNode; sub?: string; extra?: React.ReactNode }) {
  return (
    <div className="st-kpi">
      <small>{label}</small>
      <b><bdi dir="ltr">{value}</bdi></b>
      {sub && <small>{sub}</small>}
      {delta}
      {extra}
    </div>
  );
}

/** Change against the previous period of the same length. */
function Delta({ now, before, label, abs, unit = '%' }: { now: number; before: number; label?: string; abs?: boolean; unit?: string }) {
  if (!before && !now) return null;
  const diff = abs ? now - before : before ? Math.round(((now - before) / before) * 100) : null;
  if (diff == null) return <span className="st-tag sky">{tx('studio.coach.Dashboard.35')}</span>;
  const up = diff > 0, flat = diff === 0;
  return (
    <span className={flat ? 'st-tag muted' : up ? 'st-tag sky' : 'st-tag red'} title={tx('studio.coach.Dashboard.36')} style={{ justifySelf: 'start' }}>
      {flat ? tx('studio.coach.Dashboard.37') : `${up ? '▲' : '▼'} ${Math.abs(diff)}${unit}`}{label ? ` ${label}` : ''}
    </span>
  );
}

function MonthBars({ months }: { months: { label: string; income: number; expense: number }[] }) {
  const max = Math.max(1, ...months.flatMap((x) => [x.income, x.expense]));
  const H = 110;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))`, gap: 8, direction: 'ltr' }} role="img"
      aria-label={months.map((x) => tx('studio.coach.Dashboard.38', { v0: x.label, v1: money(x.income), v2: money(x.expense) })).join('. ')}>
      {months.map((x) => (
        <div key={x.label} style={{ display: 'grid', gap: 4, justifyItems: 'center' }}>
          <div style={{ height: H, display: 'flex', alignItems: 'flex-end', gap: 3 }}>
            <i style={{ width: 10, height: Math.max(2, (x.income / max) * H), borderRadius: 4, background: 'var(--st-sky)', boxShadow: x.income ? '0 0 8px rgba(62,197,255,.5)' : 'none' }} />
            <i style={{ width: 10, height: Math.max(2, (x.expense / max) * H), borderRadius: 4, background: '#ff8f9a' }} />
          </div>
          <span className="st-k" style={{ fontSize: 11 }}>{x.label}</span>
        </div>
      ))}
    </div>
  );
}

function Mini({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 12, padding: '8px 6px', display: 'grid', justifyItems: 'center', textAlign: 'center' }}>
      <b className="st-num" style={{ fontSize: 24 }}><bdi dir="ltr">{value}</bdi></b>
      <span className="st-mut" style={{ fontSize: 12, lineHeight: 1.2 }}>{label}</span>
    </div>
  );
}

/** Last 4 weeks against the 4 before them. */
function trendText(w: number[]) {
  const a = w.slice(-4).reduce((n, x) => n + x, 0), b = w.slice(-8, -4).reduce((n, x) => n + x, 0);
  if (!a && !b) return '';
  if (!b) return tx('studio.coach.Dashboard.39');
  const pct = Math.round(((a - b) / b) * 100);
  return pct > 5 ? tx('studio.coach.Dashboard.40', { v0: pct }) : pct < -5 ? tx('studio.coach.Dashboard.41', { v0: -pct }) : tx('studio.coach.Dashboard.42');
}

function RegBars({ weeks }: { weeks: number[] }) {
  const max = Math.max(1, ...weeks);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 60, direction: 'ltr' }} role="img" aria-label={tx('studio.coach.Dashboard.43', { v0: weeks.join(', ') })}>
      {weeks.map((n, k) => (
        <i key={k} style={{ flex: 1, height: `${Math.max(4, (n / max) * 100)}%`, borderRadius: 4, background: k === weeks.length - 1 ? 'var(--st-sky)' : 'rgba(62,197,255,.35)' }} />
      ))}
    </div>
  );
}

function WeekBars({ weeks }: { weeks: number[] }) {
  const max = Math.max(1, ...weeks);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 70, direction: 'ltr' }} role="img" aria-label={tx('studio.coach.Dashboard.44', { v0: weeks.join(', ') })}>
      {weeks.map((n, k) => (
        <i key={k} style={{ flex: 1, height: `${Math.max(4, (n / max) * 100)}%`, borderRadius: 4, background: k === weeks.length - 1 ? 'var(--st-vio)' : 'rgba(138,92,255,.35)' }} />
      ))}
    </div>
  );
}

function compute({ sessions, bookings, ledger }: { sessions: Session[]; bookings: Booking[]; ledger: LedgerEntry[] }, period: Period) {
  const now = new Date();
  const from = addDays(now, -period), prevFrom = addDays(now, -period * 2);
  const done = sessions.filter((s) => s.status === 'scheduled' && new Date(s.ends_at) < now);
  const startOf = new Map(sessions.map((s) => [s.id, new Date(s.starts_at)]));
  const inWin = (d: Date | undefined, a: Date, b: Date) => !!d && d >= a && d < b;
  const came = bookings.filter((b) => b.status === 'booked' && (b.attendance === 'present' || b.attendance === 'late'));
  const marked = bookings.filter((b) => b.status === 'booked' && b.attendance !== 'pending' && inWin(startOf.get(b.session_id), from, now));
  const playersIn = (a: Date, b: Date) => new Set(came.filter((x) => inWin(startOf.get(x.session_id), a, b)).map((x) => x.player_id));
  const cur = playersIn(from, now), prev = playersIn(prevFrom, from);
  const firstSeen = new Map<string, Date>();
  came.forEach((x) => {
    const d = startOf.get(x.session_id)!;
    const f = firstSeen.get(x.player_id);
    if (!f || d < f) firstSeen.set(x.player_id, d);
  });
  const fresh = [...firstSeen.values()].filter((d) => d >= from).length;
  const freshPrev = [...firstSeen.values()].filter((d) => d >= prevFrom && d < from).length;
  // registrations: a booking counts on the day it was made
  const madeAt = (b: Booking) => (b.booked_at ? new Date(b.booked_at) : startOf.get(b.session_id));
  const regs = bookings.filter((b) => inWin(madeAt(b), from, addDays(now, 1))).length;
  const regsPrev = bookings.filter((b) => inWin(madeAt(b), prevFrom, from)).length;
  const heldIn = done.filter((s) => inWin(new Date(s.starts_at), from, now));
  const heldIds = new Set(heldIn.map((s) => s.id));
  const seats = heldIn.reduce((n, s) => n + s.capacity, 0);
  const filled = bookings.filter((b) => b.status === 'booked' && heldIds.has(b.session_id)).length;
  const upcomingIds = new Set(sessions.filter((s) => s.status === 'scheduled' && new Date(s.starts_at) > now).map((s) => s.id));
  const upcoming = bookings.filter((b) => b.status === 'booked' && upcomingIds.has(b.session_id)).length;
  const regWeeks = Array.from({ length: 12 }, (_, k) => bookings.filter((b) => inWin(madeAt(b), addDays(now, -7 * (12 - k)), addDays(now, -7 * (11 - k)))).length);
  const attendances = came.filter((x) => inWin(startOf.get(x.session_id), from, now)).length;

  const day = (s: string) => new Date(`${s}T12:00:00`);
  const sum = (list: LedgerEntry[], k: 'income' | 'expense') => list.filter((e) => e.kind === k).reduce((n, e) => n + e.amount, 0);
  const curL = ledger.filter((e) => inWin(day(e.occurred_on), from, now));
  const prevL = ledger.filter((e) => inWin(day(e.occurred_on), prevFrom, from));
  const income = sum(curL, 'income'), expense = sum(curL, 'expense');
  const byCategory = ledgerCategories.filter((c) => c.kind === 'expense')
    .map((c) => ({ label: c.label, sum: curL.filter((e) => e.category === c.id).reduce((n, e) => n + e.amount, 0) }))
    .filter((c) => c.sum > 0).sort((a, b) => b.sum - a.sum);

  const months = Array.from({ length: 6 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - k), 1);
    const list = ledger.filter((e) => { const x = day(e.occurred_on); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth(); });
    return { label: d.toLocaleDateString(intlLocale(), { month: 'short' }), income: sum(list, 'income'), expense: sum(list, 'expense') };
  });
  const weeks = Array.from({ length: 12 }, (_, k) => playersIn(addDays(now, -7 * (12 - k)), addDays(now, -7 * (11 - k))).size);

  return {
    held: done.filter((s) => inWin(new Date(s.starts_at), from, now)).length,
    heldPrev: done.filter((s) => inWin(new Date(s.starts_at), prevFrom, from)).length,
    active: cur.size, activePrev: prev.size, fresh, freshPrev, attendances,
    regs, regsPrev, fill: seats ? Math.round((filled / seats) * 100) : null, upcoming, regWeeks,
    rate: marked.length ? Math.round((marked.filter((b) => b.attendance === 'present' || b.attendance === 'late').length / marked.length) * 100) : null,
    income, expense, net: income - expense, incomePrev: sum(prevL, 'income'), byCategory, months, weeks,
    ledgerEmpty: ledger.length === 0,
  };
}
