import { useEffect, useState, type ReactNode } from 'react';
import { Shell, Loading, ErrorLine, Empty, Fill, type NavItem } from '../ui';
import { money } from '../data';
import { supabase } from '../../lib/supabase';
import { isPlatformAdmin } from '../../lib/ifaApi';
import { WorkspaceMenu } from '../StudioApp';
import { UserCard, UserSearch, WithReason } from './AdminUsers';
import { venueText } from '../venue';
import { AdminDeletions } from './AdminDeletions';
import { ActivityList, activityHref } from './AdminActivity';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

/**
 * Platform admin overview for the studio (#studio/admin). Data: studio_admin_overview()
 * (supabase/migrations/20261203090000_studio_admin_overview.sql), platform admins only.
 * Coach money is shown only as totals across all coaches, never per coach.
 */
export type AdminOverviewData = {
  generated_at: string;
  today: string;
  days: number;
  users: {
    total: number; new_7d: number; new_period: number; online_now: number; active_today: number; active_7d: number; active_30d: number;
    coaches: number; families: number; players_own_account: number; no_role: number;
  };
  coaches: { total: number; new_7d: number; new_period: number; with_trainees: number; teaching_period: number; active_7d: number };
  players: { trainees: number; new_period: number; with_family: number; with_own_account: number; without_account: number; with_two_coaches: number; ended_links: number };
  sessions: { held_period: number; upcoming_7d: number; cancelled_period: number; bookings_period: number; present_period: number; marked_period: number };
  money: {
    coaches_using: number; income_month: number; expense_month: number; income_period: number; expense_period: number;
    income_total: number; expense_total: number; avg_income_per_coach_period: number | null; subscriptions: null | { mrr: number; paying: number };
  };
  daily: { day: string; new_users: number; new_coaches: number; active: number; sessions: number }[];
  coach_list: { business_id: string; business: string; owner: string; email: string | null; created_at: string; trainees: number; sessions_period: number; upcoming_7d: number; uses_ledger: boolean; last_seen: string | null }[];
  recent_users: { id: string; name: string; email: string | null; created_at: string; last_seen: string | null; is_coach: boolean; kids: number; is_player: boolean }[];
};

const nav: NavItem[] = [
  { id: 'overview', label: tx('studio.admin.AdminOverview.0'), icon: 'grid' },
  { id: 'coaches', label: tx('studio.admin.AdminOverview.1'), icon: 'whistle' },
  { id: 'users', label: tx('studio.admin.AdminOverview.2'), icon: 'user' },
  { id: 'deletions', label: tx('studio.admin.AdminOverview.121'), short: tx('studio.admin.AdminOverview.122'), icon: 'trash' },
];

type Days = 7 | 30 | 90;
const periods: [Days, string][] = [[7, tx('studio.admin.AdminOverview.3')], [30, tx('studio.admin.AdminOverview.4')], [90, tx('studio.admin.AdminOverview.5')]];

export function AdminOverview({ tab, param, sub }: { tab: string; param?: string; sub?: string }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  // the chosen period survives a visit to a tile's detail and back
  const [days, setDaysState] = useState<Days>(() => {
    const v = Number(sessionStorage.getItem('iplays.admin.days'));
    return v === 7 || v === 90 ? v : 30;
  });
  const setDays = (v: Days) => { setDaysState(v); try { sessionStorage.setItem('iplays.admin.days', String(v)); } catch { /* private mode */ } };
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const active = tab === 'coach' ? 'coaches' : tab === 'user' ? 'users' : nav.some((n) => n.id === tab) ? tab : 'overview';
  const coachId = tab === 'coach' && param ? param : null;
  const userId = tab === 'user' && param ? param : null;

  useEffect(() => {
    void isPlatformAdmin().then(setAllowed).catch(() => setAllowed(false));
  }, []);
  useEffect(() => {
    if (!allowed || !supabase) return;
    let live = true;
    setData(null);
    setError('');
    void supabase.rpc('studio_admin_overview', { p_days: days }).then(({ data: d, error: e }) => {
      if (!live) return;
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? tx('studio.admin.AdminOverview.6') : tx('studio.admin.AdminOverview.7'));
      else setData(d as AdminOverviewData);
    });
    return () => {
      live = false;
    };
  }, [allowed, days]);

  if (userId && allowed) {
    return (
      <Shell title={tx('studio.admin.AdminOverview.8')} subtitle={tx('studio.admin.AdminOverview.9')} avatar={tx('studio.admin.AdminOverview.10')} onAvatar={() => setMenu(true)} nav={nav} active="users" base="studio/admin" dark>
        <UserCard id={userId} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  if (tab === 'activity' && param && allowed) {
    return (
      <Shell title={tx('studio.admin.AdminOverview.123')} subtitle={tx('studio.admin.AdminOverview.9')} avatar={tx('studio.admin.AdminOverview.10')} onAvatar={() => setMenu(true)} nav={nav} active="overview" base="studio/admin" dark>
        <ActivityList kind={param} days={Number(sub) || 30} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  if (coachId && allowed) {
    return (
      <Shell title={tx('studio.admin.AdminOverview.11')} subtitle={tx('studio.admin.AdminOverview.12')} avatar={tx('studio.admin.AdminOverview.10')} onAvatar={() => setMenu(true)} nav={nav} active="coaches" base="studio/admin" dark>
        <CoachCard id={coachId} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  const title = active === 'coaches' ? tx('studio.admin.AdminOverview.1') : active === 'users' ? tx('studio.admin.AdminOverview.2') : active === 'deletions' ? tx('studio.admin.AdminOverview.121') : tx('studio.admin.AdminOverview.13');
  if (active === 'deletions') {
    return (
      <Shell title={title} subtitle={tx('studio.admin.AdminOverview.9')} avatar={tx('studio.admin.AdminOverview.10')} onAvatar={() => setMenu(true)} nav={nav} active={active} base="studio/admin" dark>
        {allowed === null ? <Loading /> : !allowed ? <Empty>{tx('studio.admin.AdminOverview.14')}</Empty> : <AdminDeletions />}
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  return (
    <Shell title={title} subtitle={tx('studio.admin.AdminOverview.9')} avatar={tx('studio.admin.AdminOverview.10')} onAvatar={() => setMenu(true)} nav={nav} active={active} base="studio/admin" dark>
      {allowed === null ? <Loading /> : !allowed ? (
        <Empty>{tx('studio.admin.AdminOverview.14')}</Empty>
      ) : (
        <>
          <div className="st-seg" role="tablist" aria-label={tx('studio.admin.AdminOverview.15')}>
            {periods.map(([p, l]) => (
              <button key={p} type="button" role="tab" aria-selected={days === p} className={days === p ? 'on' : ''} onClick={() => setDays(p)}>{l}</button>
            ))}
          </div>
          <ErrorLine text={error} />
          {!data ? (!error && <Loading />) : active === 'coaches' ? <Coaches d={data} /> : active === 'users' ? <Users d={data} /> : <Overview d={data} />}
        </>
      )}
      {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

const n = (x: number) => x.toLocaleString(intlLocale());
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const periodLabel = (d: AdminOverviewData) => (d.days === 7 ? tx('studio.admin.AdminOverview.3') : d.days === 90 ? tx('studio.admin.AdminOverview.5') : tx('studio.admin.AdminOverview.4'));

export function Overview({ d }: { d: AdminOverviewData }) {
  const p = periodLabel(d);
  const rate = pct(d.sessions.present_period, d.sessions.marked_period);
  const stick = pct(d.users.active_7d, d.users.total);
  return (
    <div className="st-cols">
      <div>
        <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Big label={tx('studio.admin.AdminOverview.16')} value={n(d.coaches.total)} add={d.coaches.new_period} href="#studio/admin/coaches" />
            <Big label={tx('studio.admin.AdminOverview.17')} value={n(d.players.trainees)} add={d.players.new_period} />
            <Big label={tx('studio.admin.AdminOverview.2')} value={n(d.users.total)} add={d.users.new_period} href="#studio/admin/users" />
          </div>
          <span className="st-k" style={{ color: '#e6deff' }}>{tx('studio.admin.AdminOverview.18')}{p}{' '}{tx('studio.admin.AdminOverview.19')}</span>
        </section>

        <div className="st-sec"><h2>{tx('studio.admin.AdminOverview.20')}</h2></div>
        <div className="st-kpis">
          <Kpi label={tx('studio.admin.AdminOverview.21')} value={n(d.users.online_now)} href={activityHref('online', d.days)} />
          <Kpi label={tx('studio.admin.AdminOverview.22')} value={n(d.users.active_today)} href={activityHref('today', d.days)} />
          <Kpi label={tx('studio.admin.AdminOverview.23')} value={n(d.users.active_7d)} sub={stick != null ? tx('studio.admin.AdminOverview.24', { v0: stick }) : undefined} href={activityHref('week', d.days)} />
        </div>
        <div className="st-kpis">
          <Kpi label={tx('studio.admin.AdminOverview.25')} value={n(d.users.active_30d)} href={activityHref('month', d.days)} />
          <Kpi label={tx('studio.admin.AdminOverview.26')} value={n(d.coaches.active_7d)} href={activityHref('coaches_week', d.days)} />
          <Kpi label={tx('studio.admin.AdminOverview.27')} value={n(d.coaches.teaching_period)} sub={tx('studio.admin.AdminOverview.28', { v0: p })} href={activityHref('teaching', d.days)} />
        </div>
        <span className="st-k">{tx('studio.admin.AdminOverview.124')}</span>

        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminOverview.29')}{p}{' '}{tx('studio.admin.AdminOverview.19')}</h2>
          <Bars label={tx('studio.admin.AdminOverview.30')} values={d.daily.map((x) => x.active)} color="var(--st-vio)" />
          <Bars label={tx('studio.admin.AdminOverview.31')} values={d.daily.map((x) => x.new_users)} color="var(--st-sky)" />
          <Bars label={tx('studio.admin.AdminOverview.32')} values={d.daily.map((x) => x.new_coaches)} color="var(--st-gold)" />
          <Bars label={tx('studio.admin.AdminOverview.33')} values={d.daily.map((x) => x.sessions)} color="#ff8f9a" />
        </section>
      </div>

      <div>
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminOverview.34')}</h2>
          <div className="st-todo" style={{ margin: 0 }}>
            <span className="grow"><b>{tx('studio.admin.AdminOverview.35')}</b><span className="sub">{tx('studio.admin.AdminOverview.36')}</span></span>
          </div>
          <span className="st-k">{tx('studio.admin.AdminOverview.37')}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={money(d.money.income_month)} label={tx('studio.admin.AdminOverview.38')} />
            <Mini value={money(d.money.income_period)} label={tx('studio.admin.AdminOverview.39', { v0: p })} />
            <Mini value={money(d.money.income_total)} label={tx('studio.admin.AdminOverview.40')} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={money(d.money.expense_period)} label={tx('studio.admin.AdminOverview.41', { v0: p })} />
            <Mini value={n(d.money.coaches_using)} label={tx('studio.admin.AdminOverview.42')} />
            <Mini value={d.money.avg_income_per_coach_period != null ? money(d.money.avg_income_per_coach_period) : '–'} label={tx('studio.admin.AdminOverview.43')} />
          </div>
          {d.money.avg_income_per_coach_period == null && <span className="st-k">{tx('studio.admin.AdminOverview.44')}</span>}
        </section>

        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminOverview.45')}</h2>
          <Line label={tx('studio.admin.AdminOverview.46')} value={d.players.with_family} of={d.players.trainees} />
          <Line label={tx('studio.admin.AdminOverview.47')} value={d.players.with_own_account} of={d.players.trainees} />
          <Line label={tx('studio.admin.AdminOverview.48')} value={d.players.without_account} of={d.players.trainees} />
          <Line label={tx('studio.admin.AdminOverview.49')} value={d.players.with_two_coaches} of={d.players.trainees} />
          <span className="st-k">{n(d.users.families)}{' '}{tx('studio.admin.AdminOverview.50')}{' '}{n(d.players.ended_links)}{' '}{tx('studio.admin.AdminOverview.51')}</span>
        </section>

        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminOverview.52')}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={n(d.sessions.held_period)} label={tx('studio.admin.AdminOverview.53', { v0: p })} />
            <Mini value={n(d.sessions.upcoming_7d)} label={tx('studio.admin.AdminOverview.54')} />
            <Mini value={n(d.sessions.cancelled_period)} label={tx('studio.admin.AdminOverview.55')} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{tx('studio.admin.AdminOverview.56')}</span><b className="st-num" style={{ fontSize: 18 }}>{rate != null ? `${rate}%` : '–'}</b></div>
          {rate != null && <Fill value={rate} max={100} />}
          <span className="st-k">{n(d.sessions.bookings_period)}{' '}{tx('studio.admin.AdminOverview.57')}</span>
        </section>
      </div>
    </div>
  );
}

export function Coaches({ d }: { d: AdminOverviewData }) {
  const [q, setQ] = useState('');
  const list = d.coach_list.filter((c) => !q.trim() || `${c.business} ${c.owner} ${c.email ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className="st-kpis">
        <Kpi label={tx('studio.admin.AdminOverview.16')} value={n(d.coaches.total)} sub={tx('studio.admin.AdminOverview.58', { v0: n(d.coaches.new_7d) })} />
        <Kpi label={tx('studio.admin.AdminOverview.59')} value={n(d.coaches.with_trainees)} sub={pctText(d.coaches.with_trainees, d.coaches.total)} />
        <Kpi label={tx('studio.admin.AdminOverview.60')} value={n(d.coaches.teaching_period)} sub={tx('studio.admin.AdminOverview.28', { v0: periodLabel(d) })} />
      </div>
      <div className="st-form"><input type="search" style={{ width: '100%' }} placeholder={tx('studio.admin.AdminOverview.61')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('studio.admin.AdminOverview.62')} /></div>
      <section className="st-card">
        {list.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminOverview.63')}</span> : list.map((c) => (
          <a key={c.business_id} href={`#studio/admin/coach/${c.business_id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{c.business}</b>
              <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{[c.owner, c.email].filter(Boolean).join(' · ')}</span>
              <span className="st-k">{tx('studio.admin.AdminOverview.64')}{' '}{dateText(c.created_at)}{' '}{tx('studio.admin.AdminOverview.65')}{' '}{c.last_seen ? agoText(c.last_seen) : tx('studio.admin.AdminOverview.66')}{c.uses_ledger ? tx('studio.admin.AdminOverview.67') : ''}</span>
            </span>
            <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
              <b className="st-num" style={{ fontSize: 22 }}>{c.trainees}</b><small className="st-mut">{tx('studio.admin.AdminOverview.68')}</small>
            </span>
            <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
              <b className="st-num" style={{ fontSize: 22 }}>{c.sessions_period}</b><small className="st-mut">{tx('studio.admin.AdminOverview.52')}</small>
            </span>
          </a>
        ))}
      </section>
      {d.coach_list.length >= 200 && <span className="st-k">{tx('studio.admin.AdminOverview.69')}</span>}
    </>
  );
}

export function Users({ d }: { d: AdminOverviewData }) {
  return (
    <>
      <div className="st-kpis">
        <Kpi label={tx('studio.admin.AdminOverview.70')} value={n(d.users.total)} sub={tx('studio.admin.AdminOverview.58', { v0: n(d.users.new_7d) })} />
        <Kpi label={tx('studio.admin.AdminOverview.1')} value={n(d.users.coaches)} />
        <Kpi label={tx('studio.admin.AdminOverview.71')} value={n(d.users.families)} />
      </div>
      <div className="st-kpis">
        <Kpi label={tx('studio.admin.AdminOverview.72')} value={n(d.users.players_own_account)} />
        <Kpi label={tx('studio.admin.AdminOverview.73')} value={n(d.users.no_role)} sub={tx('studio.admin.AdminOverview.74')} />
        <Kpi label={tx('studio.admin.AdminOverview.25')} value={n(d.users.active_30d)} />
      </div>
      <UserSearch />
    </>
  );
}

function pctText(part: number, whole: number) {
  const p = pct(part, whole);
  return p == null ? undefined : `${p}%`;
}
function dateText(s: string) {
  return new Date(s).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
}
function agoText(s: string) {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return tx('studio.admin.AdminOverview.75');
  if (min < 60) return tx('studio.admin.AdminOverview.76', { v0: min });
  const h = Math.round(min / 60);
  if (h < 24) return tx('studio.admin.AdminOverview.77', { v0: h });
  const days = Math.round(h / 24);
  return days === 1 ? tx('studio.admin.AdminOverview.78') : tx('studio.admin.AdminOverview.79', { v0: days });
}

function Big({ label, value, add, href }: { label: string; value: string; add: number; href?: string }) {
  const style = { display: 'grid', gap: 2, minWidth: 0, color: 'inherit', textDecoration: 'none' } as const;
  const body = (
    <>
      <b className="st-num" style={{ fontSize: 36, lineHeight: 1 }}><bdi dir="ltr">{value}</bdi></b>
      <small style={{ color: '#e6deff' }}>{label}</small>
      {add > 0 && <span className="st-tag sky" style={{ justifySelf: 'start' }}><bdi dir="ltr">+{n(add)}</bdi></span>}
    </>
  );
  return href ? <a href={href} style={style} aria-label={`${label}: ${value}`}>{body}</a> : <div style={style}>{body}</div>;
}
export function Kpi({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const body = (
    <>
      <small>{label}</small>
      <b><bdi dir="ltr">{value}</bdi></b>
      {sub && <small>{sub}</small>}
    </>
  );
  return href
    ? <a className="st-kpi link" href={href} aria-label={tx('studio.admin.AdminOverview.125', { v0: label, v1: value })}>{body}</a>
    : <div className="st-kpi">{body}</div>;
}
function Mini({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 12, padding: '8px 6px', display: 'grid', justifyItems: 'center', textAlign: 'center', minWidth: 0 }}>
      <b className="st-num" style={{ fontSize: 22 }}><bdi dir="ltr">{value}</bdi></b>
      <span className="st-mut" style={{ fontSize: 12, lineHeight: 1.2 }}>{label}</span>
    </div>
  );
}
function Line({ label, value, of }: { label: string; value: number; of: number }) {
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{label}</span><b className="st-num" style={{ fontSize: 18 }}>{n(value)}</b></div>
      <Fill value={value} max={of} />
    </div>
  );
}
function Bars({ label, values, color }: { label: string; values: number[]; color: string }): ReactNode {
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="st-k">{label}</span><span className="st-k">{tx('studio.admin.AdminOverview.80')}{' '}{n(total)}{' '}{tx('studio.admin.AdminOverview.81')}{' '}{n(max === 1 && !total ? 0 : max)}</span></div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 44, direction: 'ltr' }} role="img" aria-label={tx('studio.admin.AdminOverview.82', { v0: label, v1: values.join(', ') })}>
        {values.map((v, k) => (
          <i key={k} style={{ flex: 1, height: `${Math.max(4, (v / max) * 100)}%`, borderRadius: 3, background: color, opacity: v ? 1 : 0.25 }} />
        ))}
      </div>
    </div>
  );
}

type BusinessCard = {
  business_id: string; business: string; sport: string; phone: string; bio: string; default_price: number | null; default_venue: string;
  default_minutes: number; created_at: string; owner: string; email: string | null; last_seen: string | null;
  closed_at?: string | null; closed_reason?: string | null;
  stats: { trainees: number; ended: number; held_30d: number; upcoming_7d: number; cancelled_30d: number; present_30d: number; marked_30d: number };
  trainees: { player_id: string; name: string; birth_year: number | null; joined_at: string; has_family: boolean; has_own_account: boolean }[];
  sessions: { id: string; title: string; starts_at: string; venue: string; capacity: number; status: string; booked: number }[];
};

/** One coach's business, read-only, for platform admins. No money: each coach's books stay his own. */
export function CoachCard({ id }: { id: string }) {
  const [c, setC] = useState<BusinessCard | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    void supabase.rpc('studio_admin_business', { p_business: id }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? tx('studio.admin.AdminOverview.6') : tx('studio.admin.AdminOverview.83'));
      else setC((data as BusinessCard | null) ?? null);
    });
    return () => {
      live = false;
    };
  }, [id, version]);
  if (error) return <ErrorLine text={error} />;
  if (c === undefined) return <Loading />;
  if (c === null) return <Empty>{tx('studio.admin.AdminOverview.84')}</Empty>;
  const rate = pct(c.stats.present_30d, c.stats.marked_30d);
  const now = Date.now();
  return (
    <div className="st-cols">
      <div>
        <a href="#studio/admin/coaches" className="st-k" style={{ fontWeight: 700 }}>{tx('studio.admin.AdminOverview.85')}</a>
        <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 24 }}>{c.business}</b>
          {c.closed_at && <span className="st-tag amber" style={{ justifySelf: 'start' }}>{tx('studio.admin.AdminOverview.86')}{dateText(c.closed_at)}{c.closed_reason ? ` · ${c.closed_reason}` : ''}</span>}
          <span style={{ color: '#e6deff', overflowWrap: 'anywhere' }}>{[c.owner, c.email, c.phone].filter(Boolean).join(' · ')}</span>
          <span className="st-k" style={{ color: '#e6deff' }}>{tx('studio.admin.AdminOverview.64')}{' '}{dateText(c.created_at)}{' '}{tx('studio.admin.AdminOverview.65')}{' '}{c.last_seen ? agoText(c.last_seen) : tx('studio.admin.AdminOverview.66')}</span>
          {c.bio && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{c.bio}</p>}
          <span className="st-k" style={{ color: '#e6deff' }}>
            {[c.default_price != null ? tx('studio.admin.AdminOverview.87', { v0: money(c.default_price) }) : '', c.default_minutes ? tx('studio.admin.AdminOverview.88', { v0: c.default_minutes }) : '', venueText(c.default_venue)].filter(Boolean).join(' · ')}
          </span>
        </section>
        <div className="st-kpis">
          <Kpi label={tx('studio.admin.AdminOverview.68')} value={n(c.stats.trainees)} sub={c.stats.ended ? tx('studio.admin.AdminOverview.89', { v0: c.stats.ended }) : undefined} />
          <Kpi label={tx('studio.admin.AdminOverview.90')} value={n(c.stats.held_30d)} sub={c.stats.cancelled_30d ? tx('studio.admin.AdminOverview.91', { v0: c.stats.cancelled_30d }) : undefined} />
          <Kpi label={tx('studio.admin.AdminOverview.56')} value={rate != null ? `${rate}%` : '–'} sub={tx('studio.admin.AdminOverview.92', { v0: n(c.stats.upcoming_7d) })} />
        </div>
        <span className="st-k">{tx('studio.admin.AdminOverview.93')}</span>
        <AdminBusinessTools card={c} onChanged={() => setVersion((v) => v + 1)} />
      </div>
      <div>
        <section className="st-card">
          <h2 style={{ margin: '0 0 4px' }}>{tx('studio.admin.AdminOverview.68')}</h2>
          {c.trainees.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminOverview.94')}</span> : c.trainees.map((t) => (
            <div key={t.player_id} className="st-row">
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{t.name}</b>
                <span className="st-k">{t.birth_year ?? ''}{t.birth_year ? ' · ' : ''}{tx('studio.admin.AdminOverview.95')}{' '}{dateText(t.joined_at)}</span>
              </span>
              {t.has_family ? <span className="st-tag sky">{tx('studio.admin.AdminOverview.96')}</span> : t.has_own_account ? <span className="st-tag gold">{tx('studio.admin.AdminOverview.97')}</span> : <span className="st-tag muted">{tx('studio.admin.AdminOverview.98')}</span>}
            </div>
          ))}
        </section>
        <section className="st-card">
          <h2 style={{ margin: '0 0 4px' }}>{tx('studio.admin.AdminOverview.99')}</h2>
          {c.sessions.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminOverview.100')}</span> : c.sessions.map((s) => (
            <div key={s.id} className="st-row">
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{s.title}</b>
                <span className="st-k">{new Date(s.starts_at).toLocaleString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · {venueText(s.venue)}</span>
              </span>
              {s.status === 'cancelled' ? <span className="st-tag red">{tx('studio.admin.AdminOverview.101')}</span>
                : <span className={new Date(s.starts_at).getTime() > now ? 'st-tag sky' : 'st-tag muted'}><bdi dir="ltr">{s.booked}/{s.capacity}</bdi></span>}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Super Admin: edit the coach's card (logged, undo in the user's log) and close / reopen the business. */
function AdminBusinessTools({ card, onChanged }: { card: BusinessCard; onChanged: () => void }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: card.business, phone: card.phone ?? '', sport: card.sport, bio: card.bio ?? '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const call = async (fn: string, args: Record<string, unknown>, done: string) => {
    if (!supabase) return;
    setBusy(true); setError(''); setMsg('');
    const { error: e } = await supabase.rpc(fn, args);
    setBusy(false);
    if (e) { setError(e.code === 'PGRST202' || e.code === '42883' ? tx('studio.admin.AdminOverview.102') : tx('studio.admin.AdminOverview.103')); return; }
    setMsg(done); setEdit(false); onChanged();
  };
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.admin.AdminOverview.104')}>
      <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminOverview.104')}</h2>
      {!edit ? (
        <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => { setF({ name: card.business, phone: card.phone ?? '', sport: card.sport, bio: card.bio ?? '' }); setEdit(true); }}>{tx('studio.admin.AdminOverview.105')}</button>
      ) : (
        <form className="st-form" onSubmit={(e) => { e.preventDefault(); void call('studio_admin_update_business', { p_business: card.business_id, p_name: f.name, p_phone: f.phone, p_sport: f.sport, p_bio: f.bio }, tx('studio.admin.AdminOverview.106')); }}>
          <label>{tx('studio.admin.AdminOverview.107')}<input value={f.name} maxLength={120} required onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>{tx('studio.admin.AdminOverview.108')}<input value={f.phone} maxLength={30} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>{tx('studio.admin.AdminOverview.109')}
            <select value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value })}>
              <option value="football">{tx('studio.admin.AdminOverview.110')}</option>
              <option value="basketball">{tx('studio.admin.AdminOverview.111')}</option>
            </select>
          </label>
          <label>{tx('studio.admin.AdminOverview.112')}<textarea value={f.bio} maxLength={1000} rows={3} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
          <div className="st-actions">
            <button className="st-btn" disabled={busy || !f.name.trim()}>{busy ? tx('studio.admin.AdminOverview.113') : tx('studio.admin.AdminOverview.114')}</button>
            <button type="button" className="st-btn plain" onClick={() => setEdit(false)}>{tx('studio.admin.AdminOverview.115')}</button>
          </div>
        </form>
      )}
      {card.closed_at ? (
        <button type="button" className="st-btn" style={{ justifySelf: 'start' }} disabled={busy}
          onClick={() => void call('studio_admin_reopen_business', { p_business: card.business_id }, tx('studio.admin.AdminOverview.116'))}>{tx('studio.admin.AdminOverview.117')}</button>
      ) : (
        <WithReason label={tx('studio.admin.AdminOverview.118')} warn={tx('studio.admin.AdminOverview.119')}
          onConfirm={(reason) => call('studio_admin_close_business', { p_business: card.business_id, p_reason: reason }, tx('studio.admin.AdminOverview.120'))} />
      )}
      {msg && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </section>
  );
}
