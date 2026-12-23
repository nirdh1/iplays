/**
 * The coach's home ("ראשי"): what is on today and what needs attention, in a few seconds.
 * Everything comes from real data (sessions, bookings, roster, ledger, punch cards, pay reports,
 * join requests); a number that cannot be read is shown as "–", never invented.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { ErrorLine, Loading, Todo } from '../ui';
import { initials } from '../StudioApp';
import { venueText } from '../venue';
import {
  accounts, addDays, bookingsFor, fmtDay, fmtTime, healthStatus, healthState, ledgerBetween, money, payReports, roster, sameDay,
  sessionsBetween, startOfWeek, trialRequests,
  type Account, type Booking, type Business, type HealthStatus, type LedgerEntry, type PayReport, type Session, type Trainee, type TrialRequest,
} from '../data';
import { wasReported } from './Live';
import { TrialInbox } from './PublicPage';
import { tx } from '../../i18n';

type Data = {
  sessions: Session[]; bookings: Booking[]; trainees: Trainee[];
  ledger: LedgerEntry[] | null; accounts: Account[] | null; pays: PayReport[] | null; trials: TrialRequest[]; health: HealthStatus[];
};

const ACTIVE_DAYS = 60;
/** A trainee is active when they attended or are booked within the last 60 days, or are booked ahead. */
export function activeIds(sessions: Session[], bookings: Booking[], now = new Date()) {
  const start = new Map(sessions.map((s) => [s.id, new Date(s.starts_at)]));
  const cut = addDays(now, -ACTIVE_DAYS);
  return new Set(bookings.filter((b) => b.status === 'booked' && (start.get(b.session_id) ?? new Date(0)) >= cut).map((b) => b.player_id));
}

function useHomeData(business: Business) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let live = true;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    (async () => {
      const sessions = await sessionsBetween(business.id, addDays(now, -ACTIVE_DAYS), addDays(now, 14));
      const [bookings, trainees, ledger, accs, pays, trials, health] = await Promise.all([
        bookingsFor(business.id, sessions.map((s) => s.id)),
        roster(business.id),
        ledgerBetween(business.id, monthStart, addDays(now, 1)).catch(() => null),
        accounts(business.id).catch(() => null),
        payReports(business.id).catch(() => null),
        trialRequests(business.id),
        healthStatus(business.id),
      ]);
      if (live) setData({ sessions, bookings, trainees, ledger, accounts: accs, pays, trials, health });
    })().catch(() => live && setError(tx('studio.coach.Home.0')));
    return () => { live = false; };
  }, [business.id, rev]);
  return { data, error, reload: useCallback(() => setRev((r) => r + 1), []) };
}

export function CoachHome({ business }: { business: Business }) {
  const { data, error } = useHomeData(business);
  const v = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const live = data.sessions.filter((s) => s.status === 'scheduled');
    const booked = (id: string) => data.bookings.filter((b) => b.session_id === id && b.status === 'booked');
    const today = data.sessions.filter((s) => sameDay(new Date(s.starts_at), now));
    const next = live.find((s) => new Date(s.ends_at) > now);
    const wk0 = startOfWeek(now);
    const week = live.filter((s) => new Date(s.starts_at) >= wk0 && new Date(s.starts_at) < addDays(wk0, 7)).length;
    const active = activeIds(data.sessions, data.bookings, now);
    const income = data.ledger ? data.ledger.filter((e) => e.kind === 'income').reduce((n, e) => n + e.amount, 0) : null;
    const owing = data.accounts ? data.accounts.filter((a) => a.balance > 0) : null;
    const owed = owing ? owing.reduce((n, a) => n + a.balance, 0) : null;
    const soon = addDays(now, 14);
    const ending = data.accounts
      ? data.accounts.filter((a) => a.cards_open > 0 && (a.sessions_left <= 1 || (a.next_expiry != null && new Date(a.next_expiry) <= soon)))
      : null;
    const unmarked = live.filter((s) => new Date(s.ends_at) < now && booked(s.id).some((b) => b.attendance === 'pending')).reverse();
    const toReport = live
      .filter((s) => new Date(s.ends_at) < now && new Date(s.ends_at) > addDays(now, -4) && !wasReported(s.id))
      .filter((s) => booked(s.id).some((b) => b.attendance === 'present' || b.attendance === 'late'))
      .reverse();
    const fresh = data.bookings.filter((b) => b.status === 'booked' && b.booked_at && new Date(b.booked_at) > addDays(now, -2));
    const absences = new Map<string, number>();
    const recent = new Set(live.filter((s) => new Date(s.starts_at) > addDays(now, -14)).map((s) => s.id));
    data.bookings.filter((b) => b.status === 'booked' && b.attendance === 'absent' && recent.has(b.session_id))
      .forEach((b) => absences.set(b.player_id, (absences.get(b.player_id) ?? 0) + 1));
    const often = data.trainees.filter((t) => (absences.get(t.player_id) ?? 0) >= 2);
    const trials = data.trials.filter((t) => t.status === 'new');
    const pays = (data.pays ?? []).filter((p) => p.status === 'pending');
    const healthYes = data.health.filter((h) => healthState(h) === 'yes');
    return { booked, today, next, week, active, income, owing, owed, ending, unmarked, toReport, fresh, often, trials, pays, healthYes };
  }, [data]);

  if (error) return <ErrorLine text={error} />;
  if (!data || !v) return <Loading />;
  const who = (id: string) => data.trainees.find((t) => t.player_id === id);
  const nm = (id: string) => { const t = who(id); return t ? `${t.first_name} ${t.last_name}`.trim() : ''; };
  const tasks = v.trials.length + v.pays.length + v.unmarked.length + v.toReport.length + (v.ending?.length ? 1 : 0) + (v.owing?.length ? 1 : 0) + v.often.length + v.healthYes.length + (v.fresh.length ? 1 : 0);

  return (
    <div className="st-home">
      <div className="st-kpis four" aria-label={tx('studio.coach.Home.1')}>
        <Kpi icon="team" label={tx('studio.coach.Home.2')} value={String(v.active.size)} sub={tx('studio.coach.Home.3', { v0: data.trainees.length })} href="#studio/coach/trainees" />
        <Kpi icon="calendar" label={tx('studio.coach.Home.4')} value={String(v.week)} href="#studio/coach/calendar/week" />
        <Kpi icon="wallet" label={tx('studio.coach.Home.5')} value={v.income == null ? '–' : money(v.income)} href="#studio/coach/payments" />
        <Kpi icon="card" label={tx('studio.coach.Home.6')} value={v.owed == null ? '–' : money(v.owed)} sub={v.owing?.length ? tx('studio.coach.Home.7', { v0: v.owing.length }) : undefined} tone={v.owed ? 'gold' : undefined} href="#studio/coach/payments/debts" />
      </div>

      <div className="st-cols">
        <div>
          <section className="st-card" aria-labelledby="h-today">
            <div className="st-card-head">
              <h2 id="h-today">{tx('studio.coach.Home.8')}</h2>
              <a href="#studio/coach/calendar/day">{tx('studio.coach.Home.9')}</a>
            </div>
            {v.today.length === 0 ? (
              <p className="st-mut" style={{ margin: 0 }}>{tx('studio.coach.Home.10')}</p>
            ) : v.today.map((s) => {
              const n = v.booked(s.id).length;
              const past = new Date(s.ends_at) < new Date();
              return (
                <a key={s.id} className="st-row" href={s.status === 'cancelled' ? '#studio/coach/calendar/day' : `#studio/coach/live/${s.id}`}>
                  <b className="st-num" style={{ fontSize: 20, minWidth: 52 }}>{fmtTime(s.starts_at)}</b>
                  <span className="grow" style={{ display: 'grid' }}>
                    <b>{s.title}</b>
                    <span className="st-mut">{venueText(s.venue)}</span>
                  </span>
                  {s.status === 'cancelled' ? <span className="st-tag red">{tx('studio.coach.Home.11')}</span>
                    : past ? <span className="st-tag muted">{tx('studio.coach.Home.12')}</span>
                    : <span className={n >= s.capacity ? 'st-tag gold' : 'st-tag'}>{n}/{s.capacity}</span>}
                </a>
              );
            })}
          </section>

          {v.next ? (
            <section className="st-hero vio" aria-label={tx('studio.coach.Home.13')}>
              <span className="st-k" style={{ color: '#c3aeff' }}>{tx('studio.coach.Home.13')}</span>
              <b style={{ fontSize: 20, fontWeight: 800, display: 'block', margin: '4px 0' }}>
                <span className="st-num" style={{ fontSize: 26 }}>{fmtTime(v.next.starts_at)}</span> · {v.next.title}
              </b>
              <span className="st-mut" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <Icon name="calendar" size={15} /> {sameDay(new Date(v.next.starts_at), new Date()) ? tx('studio.coach.Home.14') : fmtDay(v.next.starts_at)}
                <Icon name="pin" size={15} /> {venueText(v.next.venue)}
              </span>
              <div className="st-stack" style={{ marginTop: 12 }} aria-label={tx('studio.coach.Home.15', { v0: v.booked(v.next.id).length, v1: v.next.capacity })}>
                {v.booked(v.next.id).slice(0, 8).map((b) => <span key={b.player_id} className="st-jersey in" title={nm(b.player_id)}>{who(b.player_id)?.shirt_number ?? initials(nm(b.player_id))}</span>)}
                <span className="st-k" style={{ alignSelf: 'center' }}>{v.booked(v.next.id).length}/{v.next.capacity}{' '}{tx('studio.coach.Home.16')}</span>
              </div>
              <div className="st-actions" style={{ marginTop: 12 }}>
                <a className="st-btn" href={`#studio/coach/live/${v.next.id}`}><Icon name="bolt" size={18} />{' '}{tx('studio.coach.Home.17')}</a>
                <a className="st-btn ghost" href={`#studio/coach/run/${v.next.id}`}>{tx('studio.coach.Home.18')}</a>
              </div>
            </section>
          ) : (
            <section className="st-hero vio">
              <b style={{ fontSize: 18 }}>{tx('studio.coach.Home.19')}</b>
              <p className="st-mut" style={{ margin: '6px 0 12px' }}>{tx('studio.coach.Home.20')}</p>
              <a className="st-btn" href="#studio/coach/calendar/new"><Icon name="plus" size={18} />{' '}{tx('studio.coach.Home.21')}</a>
            </section>
          )}

          <section aria-labelledby="h-quick">
            <h2 id="h-quick" className="st-sec-h">{tx('studio.coach.Home.22')}</h2>
            <div className="st-quick">
              <Quick icon="plus" label={tx('studio.coach.Home.23')} href="#studio/coach/calendar/new" />
              <Quick icon="user" label={tx('studio.coach.Home.24')} href="#studio/coach/trainees/add" />
              <Quick icon="whatsapp" label={tx('studio.coach.Home.25')} href="#studio/coach/share" />
              <Quick icon="wallet" label={tx('studio.coach.Home.26')} href="#studio/coach/payments/new" />
              <Quick icon="message" label={tx('studio.coach.Home.27')} href="#studio/coach/messages" />
              <Quick icon="clipboard" label={tx('studio.coach.Home.28')} href="#studio/coach/plans/new" />
            </div>
          </section>
        </div>

        <div>
          <section className="st-sec" aria-labelledby="h-todo">
            <h2 id="h-todo" className="st-sec-h">{tx('studio.coach.Home.29')}{' '}{tasks > 0 && <span className="st-tag gold">{tasks}</span>}</h2>
            {tasks === 0 && <div className="st-card st-mut" style={{ textAlign: 'center' }}>{tx('studio.coach.Home.30')}</div>}
            {v.pays.length > 0 && (
              <Todo icon="wallet" tone="gold" title={v.pays.length === 1 ? tx('studio.coach.Home.31') : tx('studio.coach.Home.32', { v0: v.pays.length })}
                sub={v.pays.slice(0, 3).map((p) => `${p.first_name} ${money(p.amount)}`).join(' · ')} href="#studio/coach/payments" />
            )}
            {v.unmarked.slice(0, 3).map((s) => (
              <Todo key={'u' + s.id} icon="check" tone="red" title={tx('studio.coach.Home.33')} sub={`${s.title} · ${fmtDay(s.starts_at)} ${fmtTime(s.starts_at)}`} href={`#studio/coach/live/${s.id}`} />
            ))}
            {v.toReport.slice(0, 2).map((s) => (
              <Todo key={'r' + s.id} icon="star" tone="gold" title={tx('studio.coach.Home.34', { v0: s.title })} sub={tx('studio.coach.Home.35', { v0: fmtDay(s.starts_at) })} href={`#studio/coach/report/${s.id}`} />
            ))}
            {v.ending && v.ending.length > 0 && (
              <Todo icon="card" tone="gold" title={v.ending.length === 1 ? tx('studio.coach.Home.36') : tx('studio.coach.Home.37', { v0: v.ending.length })}
                sub={v.ending.slice(0, 3).map((a) => tx('studio.coach.Home.38', { v0: nm(a.player_id).split(' ')[0], v1: a.sessions_left })).join(' · ')} href="#studio/coach/payments/cards" />
            )}
            {v.owing && v.owing.length > 0 && (
              <Todo icon="wallet" title={tx('studio.coach.Home.39', { v0: v.owing.length })} sub={tx('studio.coach.Home.40', { v0: money(v.owed ?? 0) })} href="#studio/coach/payments/debts" />
            )}
            {v.healthYes.map((h) => (
              <Todo key={'h' + h.player_id} icon="shield" tone="red" title={tx('studio.coach.Home.41', { v0: nm(h.player_id) })} sub={tx('studio.coach.Home.42')} href={`#studio/coach/trainees/${h.player_id}`} />
            ))}
            {v.fresh.length > 0 && (
              <Todo icon="user" tone="sky" title={v.fresh.length === 1 ? tx('studio.coach.Home.43') : tx('studio.coach.Home.44', { v0: v.fresh.length })}
                sub={v.fresh.slice(0, 3).map((b) => nm(b.player_id).split(' ')[0]).filter(Boolean).join(', ')} href="#studio/coach/calendar/week" />
            )}
            {v.often.map((t) => (
              <Todo key={'a' + t.player_id} icon="bell" title={tx('studio.coach.Home.45', { v0: t.first_name })} sub={tx('studio.coach.Home.46')} href={`#studio/coach/trainees/${t.player_id}`} />
            ))}
            {data.trainees.length === 0 && <Todo icon="plus" title={tx('studio.coach.Home.47')} sub={tx('studio.coach.Home.48')} href="#studio/coach/share" />}
          </section>
          <TrialInbox business={business} />
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, sub, href, tone }: { icon: IconName; label: string; value: string; sub?: string; href: string; tone?: 'gold' }) {
  return (
    <a className={tone ? `st-kpi link ${tone}` : 'st-kpi link'} href={href}>
      <small><Icon name={icon} size={15} /> {label}</small>
      <b><bdi dir="ltr">{value}</bdi></b>
      {sub && <small>{sub}</small>}
    </a>
  );
}

function Quick({ icon, label, href }: { icon: IconName; label: string; href: string }) {
  return (
    <a className="st-quick-item" href={href}>
      <span className="ic"><Icon name={icon} size={22} /></span>
      <span>{label}</span>
    </a>
  );
}
