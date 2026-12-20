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
  { id: 'overview', label: 'סקירה', icon: 'grid' },
  { id: 'coaches', label: 'מאמנים', icon: 'whistle' },
  { id: 'users', label: 'משתמשים', icon: 'user' },
  { id: 'deletions', label: 'מחיקת חשבונות', short: 'מחיקות', icon: 'trash' },
];

type Days = 7 | 30 | 90;
const periods: [Days, string][] = [[7, '7 ימים'], [30, '30 יום'], [90, '3 חודשים']];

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
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? 'קובץ ה-SQL של דף המנהל עוד לא הורץ ב-Supabase.' : 'טעינת הנתונים נכשלה');
      else setData(d as AdminOverviewData);
    });
    return () => {
      live = false;
    };
  }, [allowed, days]);

  if (userId && allowed) {
    return (
      <Shell title="משתמש" subtitle="ניהול iPlays" avatar="מנ" onAvatar={() => setMenu(true)} nav={nav} active="users" base="studio/admin" dark>
        <UserCard id={userId} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  if (tab === 'activity' && param && allowed) {
    return (
      <Shell title="פירוט פעילות" subtitle="ניהול iPlays" avatar="מנ" onAvatar={() => setMenu(true)} nav={nav} active="overview" base="studio/admin" dark>
        <ActivityList kind={param} days={Number(sub) || 30} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  if (coachId && allowed) {
    return (
      <Shell title="כרטיס עסק" subtitle="ניהול iPlays · צפייה בלבד" avatar="מנ" onAvatar={() => setMenu(true)} nav={nav} active="coaches" base="studio/admin" dark>
        <CoachCard id={coachId} />
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  const title = active === 'coaches' ? 'מאמנים' : active === 'users' ? 'משתמשים' : active === 'deletions' ? 'מחיקת חשבונות' : 'מבט על';
  if (active === 'deletions') {
    return (
      <Shell title={title} subtitle="ניהול iPlays" avatar="מנ" onAvatar={() => setMenu(true)} nav={nav} active={active} base="studio/admin" dark>
        {allowed === null ? <Loading /> : !allowed ? <Empty>הדף הזה פתוח רק למנהלי המערכת.</Empty> : <AdminDeletions />}
        {menu && <WorkspaceMenu current="admin" onClose={() => setMenu(false)} />}
      </Shell>
    );
  }
  return (
    <Shell title={title} subtitle="ניהול iPlays" avatar="מנ" onAvatar={() => setMenu(true)} nav={nav} active={active} base="studio/admin" dark>
      {allowed === null ? <Loading /> : !allowed ? (
        <Empty>הדף הזה פתוח רק למנהלי המערכת.</Empty>
      ) : (
        <>
          <div className="st-seg" role="tablist" aria-label="תקופה">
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

const n = (x: number) => x.toLocaleString('he-IL');
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const periodLabel = (d: AdminOverviewData) => (d.days === 7 ? '7 ימים' : d.days === 90 ? '3 חודשים' : '30 יום');

export function Overview({ d }: { d: AdminOverviewData }) {
  const p = periodLabel(d);
  const rate = pct(d.sessions.present_period, d.sessions.marked_period);
  const stick = pct(d.users.active_7d, d.users.total);
  return (
    <div className="st-cols">
      <div>
        <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Big label="מאמנים רשומים" value={n(d.coaches.total)} add={d.coaches.new_period} href="#studio/admin/coaches" />
            <Big label="שחקנים אצל מאמנים" value={n(d.players.trainees)} add={d.players.new_period} />
            <Big label="משתמשים" value={n(d.users.total)} add={d.users.new_period} href="#studio/admin/users" />
          </div>
          <span className="st-k" style={{ color: '#e6deff' }}>המספר הקטן: חדשים ב-{p} האחרונים</span>
        </section>

        <div className="st-sec"><h2>פעילות</h2></div>
        <div className="st-kpis">
          <Kpi label="מחוברים עכשיו" value={n(d.users.online_now)} href={activityHref('online', d.days)} />
          <Kpi label="פעילים היום" value={n(d.users.active_today)} href={activityHref('today', d.days)} />
          <Kpi label="פעילים השבוע" value={n(d.users.active_7d)} sub={stick != null ? `${stick}% מכל המשתמשים` : undefined} href={activityHref('week', d.days)} />
        </div>
        <div className="st-kpis">
          <Kpi label="פעילים בחודש" value={n(d.users.active_30d)} href={activityHref('month', d.days)} />
          <Kpi label="מאמנים פעילים השבוע" value={n(d.coaches.active_7d)} href={activityHref('coaches_week', d.days)} />
          <Kpi label="מאמנים שהעבירו אימון" value={n(d.coaches.teaching_period)} sub={`ב-${p}`} href={activityHref('teaching', d.days)} />
        </div>
        <span className="st-k">לחיצה על ריבוע מציגה מי נמצא בו.</span>

        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>כל יום ב-{p} האחרונים</h2>
          <Bars label="משתמשים פעילים" values={d.daily.map((x) => x.active)} color="var(--st-vio)" />
          <Bars label="נרשמים חדשים" values={d.daily.map((x) => x.new_users)} color="var(--st-sky)" />
          <Bars label="מאמנים חדשים" values={d.daily.map((x) => x.new_coaches)} color="var(--st-gold)" />
          <Bars label="אימונים שהתקיימו" values={d.daily.map((x) => x.sessions)} color="#ff8f9a" />
        </section>
      </div>

      <div>
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>כסף</h2>
          <div className="st-todo" style={{ margin: 0 }}>
            <span className="grow"><b>הכנסות iPlays ממנויים</b><span className="sub">עוד אין חיוב מאמנים במערכת, לכן אין כאן סכום. כשיהיה מנוי בתשלום, ההכנסה החודשית תופיע כאן.</span></span>
          </div>
          <span className="st-k">מה המאמנים רשמו בספר ההכנסות שלהם, כל המאמנים יחד. אלה סכומים שהמאמנים הקלידו, לא תשלומים שעברו דרך iPlays.</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={money(d.money.income_month)} label="הכנסות החודש" />
            <Mini value={money(d.money.income_period)} label={`הכנסות ${p}`} />
            <Mini value={money(d.money.income_total)} label="הכנסות מתחילת הדרך" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={money(d.money.expense_period)} label={`הוצאות ${p}`} />
            <Mini value={n(d.money.coaches_using)} label="מאמנים שרושמים כסף" />
            <Mini value={d.money.avg_income_per_coach_period != null ? money(d.money.avg_income_per_coach_period) : '–'} label="ממוצע למאמן" />
          </div>
          {d.money.avg_income_per_coach_period == null && <span className="st-k">ממוצע למאמן יוצג כשלפחות 3 מאמנים ירשמו כסף, כדי שלא יהיה אפשר לזהות מאמן אחד.</span>}
        </section>

        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>שחקנים</h2>
          <Line label="עם הורה רשום" value={d.players.with_family} of={d.players.trainees} />
          <Line label="עם חשבון משלהם" value={d.players.with_own_account} of={d.players.trainees} />
          <Line label="בלי אף חשבון (המאמן הוסיף)" value={d.players.without_account} of={d.players.trainees} />
          <Line label="מתאמנים אצל 2 מאמנים או יותר" value={d.players.with_two_coaches} of={d.players.trainees} />
          <span className="st-k">{n(d.users.families)} הורים ובני משפחה מחוברים לשחקנים של מאמנים. {n(d.players.ended_links)} קשרי מאמן-שחקן הסתיימו.</span>
        </section>

        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>אימונים</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            <Mini value={n(d.sessions.held_period)} label={`התקיימו ב-${p}`} />
            <Mini value={n(d.sessions.upcoming_7d)} label="מתוכננים לשבוע" />
            <Mini value={n(d.sessions.cancelled_period)} label="בוטלו" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>נוכחות</span><b className="st-num" style={{ fontSize: 18 }}>{rate != null ? `${rate}%` : '–'}</b></div>
          {rate != null && <Fill value={rate} max={100} />}
          <span className="st-k">{n(d.sessions.bookings_period)} הרשמות לאימונים שהתקיימו.</span>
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
        <Kpi label="מאמנים רשומים" value={n(d.coaches.total)} sub={`${n(d.coaches.new_7d)} חדשים השבוע`} />
        <Kpi label="עם מתאמנים" value={n(d.coaches.with_trainees)} sub={pctText(d.coaches.with_trainees, d.coaches.total)} />
        <Kpi label="העבירו אימון" value={n(d.coaches.teaching_period)} sub={`ב-${periodLabel(d)}`} />
      </div>
      <div className="st-form"><input type="search" style={{ width: '100%' }} placeholder="חיפוש מאמן, עסק או אימייל" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש מאמן" /></div>
      <section className="st-card">
        {list.length === 0 ? <span className="st-mut">אין מאמנים להצגה</span> : list.map((c) => (
          <a key={c.business_id} href={`#studio/admin/coach/${c.business_id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{c.business}</b>
              <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{[c.owner, c.email].filter(Boolean).join(' · ')}</span>
              <span className="st-k">נרשם {dateText(c.created_at)} · נראה לאחרונה {c.last_seen ? agoText(c.last_seen) : 'אף פעם'}{c.uses_ledger ? ' · רושם כסף' : ''}</span>
            </span>
            <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
              <b className="st-num" style={{ fontSize: 22 }}>{c.trainees}</b><small className="st-mut">מתאמנים</small>
            </span>
            <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
              <b className="st-num" style={{ fontSize: 22 }}>{c.sessions_period}</b><small className="st-mut">אימונים</small>
            </span>
          </a>
        ))}
      </section>
      {d.coach_list.length >= 200 && <span className="st-k">מוצגים 200 המאמנים האחרונים שנרשמו.</span>}
    </>
  );
}

export function Users({ d }: { d: AdminOverviewData }) {
  return (
    <>
      <div className="st-kpis">
        <Kpi label="כל המשתמשים" value={n(d.users.total)} sub={`${n(d.users.new_7d)} חדשים השבוע`} />
        <Kpi label="מאמנים" value={n(d.users.coaches)} />
        <Kpi label="הורים ומשפחה" value={n(d.users.families)} />
      </div>
      <div className="st-kpis">
        <Kpi label="שחקנים עם חשבון" value={n(d.users.players_own_account)} />
        <Kpi label="בלי תפקיד עדיין" value={n(d.users.no_role)} sub="נרשמו ולא המשיכו" />
        <Kpi label="פעילים בחודש" value={n(d.users.active_30d)} />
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
  return new Date(s).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' });
}
function agoText(s: string) {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  const days = Math.round(h / 24);
  return days === 1 ? 'אתמול' : `לפני ${days} ימים`;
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
    ? <a className="st-kpi link" href={href} aria-label={`${label}: ${value}. לפירוט`}>{body}</a>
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
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="st-k">{label}</span><span className="st-k">סה״כ {n(total)} · שיא {n(max === 1 && !total ? 0 : max)}</span></div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 44, direction: 'ltr' }} role="img" aria-label={`${label} לפי יום: ${values.join(', ')}`}>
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
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? 'קובץ ה-SQL של דף המנהל עוד לא הורץ ב-Supabase.' : 'טעינת כרטיס העסק נכשלה');
      else setC((data as BusinessCard | null) ?? null);
    });
    return () => {
      live = false;
    };
  }, [id, version]);
  if (error) return <ErrorLine text={error} />;
  if (c === undefined) return <Loading />;
  if (c === null) return <Empty>העסק הזה לא נמצא.</Empty>;
  const rate = pct(c.stats.present_30d, c.stats.marked_30d);
  const now = Date.now();
  return (
    <div className="st-cols">
      <div>
        <a href="#studio/admin/coaches" className="st-k" style={{ fontWeight: 700 }}>חזרה לכל המאמנים</a>
        <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 24 }}>{c.business}</b>
          {c.closed_at && <span className="st-tag amber" style={{ justifySelf: 'start' }}>העסק סגור מ-{dateText(c.closed_at)}{c.closed_reason ? ` · ${c.closed_reason}` : ''}</span>}
          <span style={{ color: '#e6deff', overflowWrap: 'anywhere' }}>{[c.owner, c.email, c.phone].filter(Boolean).join(' · ')}</span>
          <span className="st-k" style={{ color: '#e6deff' }}>נרשם {dateText(c.created_at)} · נראה לאחרונה {c.last_seen ? agoText(c.last_seen) : 'אף פעם'}</span>
          {c.bio && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{c.bio}</p>}
          <span className="st-k" style={{ color: '#e6deff' }}>
            {[c.default_price != null ? `מחיר לאימון ${money(c.default_price)}` : '', c.default_minutes ? `${c.default_minutes} דק׳` : '', venueText(c.default_venue)].filter(Boolean).join(' · ')}
          </span>
        </section>
        <div className="st-kpis">
          <Kpi label="מתאמנים" value={n(c.stats.trainees)} sub={c.stats.ended ? `${c.stats.ended} עזבו` : undefined} />
          <Kpi label="אימונים ב-30 יום" value={n(c.stats.held_30d)} sub={c.stats.cancelled_30d ? `${c.stats.cancelled_30d} בוטלו` : undefined} />
          <Kpi label="נוכחות" value={rate != null ? `${rate}%` : '–'} sub={`${n(c.stats.upcoming_7d)} אימונים השבוע`} />
        </div>
        <span className="st-k">כספי העסק לא מוצגים כאן. ספר ההכנסות של כל מאמן נשאר פרטי שלו.</span>
        <AdminBusinessTools card={c} onChanged={() => setVersion((v) => v + 1)} />
      </div>
      <div>
        <section className="st-card">
          <h2 style={{ margin: '0 0 4px' }}>מתאמנים</h2>
          {c.trainees.length === 0 ? <span className="st-mut">אין עדיין מתאמנים</span> : c.trainees.map((t) => (
            <div key={t.player_id} className="st-row">
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{t.name}</b>
                <span className="st-k">{t.birth_year ?? ''}{t.birth_year ? ' · ' : ''}הצטרף {dateText(t.joined_at)}</span>
              </span>
              {t.has_family ? <span className="st-tag sky">הורה רשום</span> : t.has_own_account ? <span className="st-tag gold">חשבון שחקן</span> : <span className="st-tag muted">בלי חשבון</span>}
            </div>
          ))}
        </section>
        <section className="st-card">
          <h2 style={{ margin: '0 0 4px' }}>אימונים, 30 יום אחורה ושבועיים קדימה</h2>
          {c.sessions.length === 0 ? <span className="st-mut">אין אימונים בטווח הזה</span> : c.sessions.map((s) => (
            <div key={s.id} className="st-row">
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{s.title}</b>
                <span className="st-k">{new Date(s.starts_at).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · {venueText(s.venue)}</span>
              </span>
              {s.status === 'cancelled' ? <span className="st-tag red">בוטל</span>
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
    if (e) { setError(e.code === 'PGRST202' || e.code === '42883' ? 'קובץ ה-SQL של עריכת וסגירת עסקים עוד לא הורץ ב-Supabase.' : 'הפעולה נכשלה'); return; }
    setMsg(done); setEdit(false); onChanged();
  };
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label="ניהול העסק">
      <h2 style={{ margin: 0 }}>ניהול העסק</h2>
      {!edit ? (
        <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => { setF({ name: card.business, phone: card.phone ?? '', sport: card.sport, bio: card.bio ?? '' }); setEdit(true); }}>עריכת פרטי העסק</button>
      ) : (
        <form className="st-form" onSubmit={(e) => { e.preventDefault(); void call('studio_admin_update_business', { p_business: card.business_id, p_name: f.name, p_phone: f.phone, p_sport: f.sport, p_bio: f.bio }, 'נשמר. אפשר לבטל ביומן של המאמן.'); }}>
          <label>שם העסק<input value={f.name} maxLength={120} required onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>טלפון<input value={f.phone} maxLength={30} inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label>ענף
            <select value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value })}>
              <option value="football">כדורגל</option>
              <option value="basketball">כדורסל</option>
            </select>
          </label>
          <label>תיאור<textarea value={f.bio} maxLength={1000} rows={3} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
          <div className="st-actions">
            <button className="st-btn" disabled={busy || !f.name.trim()}>{busy ? 'שומר…' : 'שמירה'}</button>
            <button type="button" className="st-btn plain" onClick={() => setEdit(false)}>ביטול</button>
          </div>
        </form>
      )}
      {card.closed_at ? (
        <button type="button" className="st-btn" style={{ justifySelf: 'start' }} disabled={busy}
          onClick={() => void call('studio_admin_reopen_business', { p_business: card.business_id }, 'העסק נפתח מחדש.')}>פתיחת העסק מחדש</button>
      ) : (
        <WithReason label="סגירת העסק" warn="המאמן לא ייכנס לסביבת המאמן והדף הציבורי יוסתר. שום נתון לא נמחק, ואפשר לפתוח מחדש."
          onConfirm={(reason) => call('studio_admin_close_business', { p_business: card.business_id, p_reason: reason }, 'העסק נסגר. הנתונים נשמרו.')} />
      )}
      {msg && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </section>
  );
}
