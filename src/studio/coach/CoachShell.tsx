import { useCallback, useEffect, useState } from 'react';
import { StaffCard } from './Staff';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Shell, Loading, ErrorLine, Empty, type NavItem } from '../ui';
import { WorkspaceMenu, initials, isClubOnly } from '../StudioApp';
import {
  addDays, attendance, bookingsFor, cancelSession, deleteSession, createBusiness, createInvite, createSeries, createSession, endSeries, extendSeries, fmtDay, fmtTime, rideDirLabel, sessionExtras, sessionRides, waiveLateCancel, type RideNeed, type SessionExtras,
  friendly, groups as loadGroups, myBusinesses, roster, sameDay, sessionsBetween, startOfWeek, updateSession, updateBusiness,
  setSessionNote, traineeGames, myPlan, planLocked, applyCoupon, checkCoupon, LAUNCH_FREE, type MyPlan, sessionToRun, myClubs, staffSessions, staffList, assignCoach, assignCoachSeries, coachBook, type Club, type StaffMember, type StaffSession, type Booking, type Business, type Group, type Session, type Trainee, type TraineeGame,
} from '../data';
import { TraineeCard } from './TraineeCard';
import { LiveCheckin, TrainingReport } from './Live';
import { CoachHome } from './Home';
import { CoachMoney } from './Money';
import { Squad } from './Squad';
import { TimeGrid, Sheet, dateInput, timeInput } from '../TimeGrid';
import { SessionAlbums } from './Albums';
import { CoachLocked, CoachSettings } from './Settings';
import { Flow } from '../ui';
import { SportCards } from '../../components/SportCards';
import { isCoachSport, sportLabelOf, type CoachSport } from '../../lib/coachSports';
import { signupSport } from '../../auth/signup';
import { CoachMessages, SessionRemind } from './Messages';
import { CoachRun, CoachTraining, SessionPlan } from './Plans';
import { sessionPlanLinks, type SessionPlanLink } from '../data';
import { joinVenue, linkError, splitVenue, VenueFields, venueText, WazeButton } from '../venue';
import { siteBase } from '../../lib/native';
import { CoachAssistant } from './Assistant';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

/** The coach's menu: six areas, settings and sign-out apart at the bottom. Older addresses still open
 * (today -> calendar day view, players -> trainees, plans/library -> training center, money -> payments). */
const nav: NavItem[] = [
  { id: 'dash', label: tx('studio.coach.CoachShell.0'), icon: 'dashboard' },
  { id: 'calendar', label: tx('studio.coach.CoachShell.1'), icon: 'calendar' },
  { id: 'trainees', label: tx('studio.coach.CoachShell.2'), icon: 'team' },
  { id: 'training', label: tx('studio.coach.CoachShell.3'), short: tx('studio.coach.CoachShell.4'), icon: 'clipboard' },
  { id: 'payments', label: tx('studio.coach.CoachShell.5'), icon: 'wallet' },
  { id: 'messages', label: tx('studio.coach.CoachShell.6'), icon: 'message' },
];
const alias: Record<string, string> = {
  today: 'calendar', players: 'trainees', plans: 'training', library: 'training', programs: 'training', homework: 'training',
  money: 'payments', business: 'payments',
};

export function CoachShell({ tab, param, sub = '' }: { tab: string; param: string; sub?: string }) {
  const { session, profile, signOut } = useAuth();
  const userId = session?.user.id;
  const [biz, setBiz] = useState<Business[] | null>(null);
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!userId) return;
    myBusinesses(userId).then(setBiz).catch(() => setError(tx('studio.coach.CoachShell.7')));
    myClubs().then(setClubs);
  }, [userId]);
  const business = biz?.[0];
  // the coach plan: every business has a free trial (a month, two with a trial coupon); when it ends the coach
  // app is closed until iPlays opens it (parents and players are never locked, nothing is charged).
  // If the plan cannot be read (for example before its SQL runs), the business stays open.
  const [plan, setPlan] = useState<MyPlan | null | undefined>(undefined);
  useEffect(() => {
    if (!business) return;
    let live = true;
    myPlan(business.id).then((p) => live && setPlan(p)).catch(() => live && setPlan(null));
    return () => { live = false; };
  }, [business?.id]);

  if (error) return <Flow><ErrorLine text={error} /></Flow>;
  if (!biz || !clubs) return <Flow><Loading /></Flow>;
  // a coach only on a club's staff (no business of their own): straight to the club, unless opening one
  if (!business && clubs.length && tab !== 'setup') {
    window.location.replace(`#studio/club/${clubs[0].id}/calendar`);
    return <Flow><Loading /></Flow>;
  }
  if (!business) return (
    <>
      <CoachSetup onCreated={(b) => { setBiz([b]); window.location.hash = 'studio/coach/share'; }} onMenu={() => setMenu(true)} />
      {menu && <WorkspaceMenu current="coach" onClose={() => setMenu(false)} />}
    </>
  );
  if (business.closed_at) return (
    <>
      <Flow>
        <section className="st-card" style={{ display: 'grid', gap: 10, maxWidth: 520, margin: '40px auto' }} role="alert">
          <b style={{ fontSize: 20 }}>{tx('studio.coach.CoachShell.8')}{business.name}{tx('studio.coach.CoachShell.9')}</b>
          <span className="st-mut">{tx('studio.coach.CoachShell.10')}</span>
          <div className="st-actions">
            <a className="st-btn" href="#studio/feedback">{tx('studio.coach.CoachShell.11')}</a>
            <button type="button" className="st-btn plain" onClick={() => setMenu(true)}>{tx('studio.coach.CoachShell.12')}</button>
          </div>
        </section>
      </Flow>
      {menu && <WorkspaceMenu current="coach" onClose={() => setMenu(false)} />}
    </>
  );
  if (plan === undefined) return <Flow><Loading /></Flow>;
  if (planLocked(plan)) return (
    <>
      <CoachLocked business={business} plan={plan!} onPlan={setPlan} onMenu={() => setMenu(true)} />
      {menu && <WorkspaceMenu current="coach" onClose={() => setMenu(false)} />}
    </>
  );
  // a business from before the two-sport change (tennis, swimming, ...): pick football or basketball; nothing is deleted
  if (!isCoachSport(business.sport)) return <SportPrompt business={business} onSaved={(b) => setBiz([b, ...biz.slice(1)])} />;
  if (tab === 'share') return <CoachShare business={business} />;
  if (tab === 'live' && param) return <LiveCheckin business={business} sessionId={param} />;
  if (tab === 'report' && param) return <TrainingReport business={business} sessionId={param} />;
  if (tab === 'run' && param) return <RunLoader business={business} sessionId={param} />;

  const active = nav.some((n) => n.id === tab) || tab === 'settings' || tab === 'staff' ? tab : alias[tab] ?? 'dash';
  const first = profile?.full_name?.split(' ')[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? tx('studio.coach.CoachShell.13') : hour < 18 ? tx('studio.coach.CoachShell.14') : tx('studio.coach.CoachShell.15');
  const today = new Date().toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

  let body;
  if (active === 'settings') body = <CoachSettings business={business} onSaved={(b) => setBiz([b])} />;
  else if (active === 'staff') body = <div style={{ maxWidth: 640 }}><StaffCard business={business} /></div>;
  else if (active === 'messages') body = <CoachMessages key={param} business={business} playerId={param || undefined} />;
  else if (active === 'calendar') {
    const initial = tab === 'today' ? 'day' : (['day', 'week', 'month', 'list'] as const).find((v) => v === param);
    body = <CoachCalendar key={tab + param} business={business} openNew={param === 'new'} initial={initial} />;
  }
  else if (active === 'trainees')
    body = param && !['invite', 'add', 'requests', 'groups', 'inactive'].includes(param) ? <TraineeCard business={business} playerId={param} /> : <Squad business={business} focus={param} />;
  else if (active === 'training') body = <CoachTraining business={business} view={tab === 'library' ? 'library' : tab === 'plans' ? 'plans' : tab === 'programs' ? 'programs' : tab === 'homework' ? 'homework' : 'hub'} param={param} sub={sub} />;
  else if (active === 'payments') body = <CoachMoney business={business} openNew={param === 'new'} focus={param} />;
  else body = <CoachHome business={business} />;
  // the last week of the trial: a quiet line on the home screen, linking to the plan card in settings
  const trialNote = !LAUNCH_FREE && active === 'dash' && plan?.status === 'trial' && plan.days_left != null && plan.days_left <= 7
    ? <a className="st-card" href="#studio/coach/settings" style={{ display: 'block', color: 'inherit', textDecoration: 'none', marginBottom: 12 }}>
        <b>{plan.days_left <= 1 ? tx('studio.coach.CoachShell.16') : tx('studio.coach.CoachShell.17', { v0: plan.days_left })}</b>
        <span className="st-mut">{' '}{tx('studio.coach.CoachShell.18')}</span>
      </a>
    : null;

  return (
    <Shell
      title={active === 'dash' ? `${greet}${first ? `, ${first}` : ''}` : active === 'settings' ? tx('studio.coach.CoachShell.19') : active === 'staff' ? tx('studio.coach.CoachShell.20') : nav.find((n) => n.id === active)!.label}
      subtitle={active === 'dash' ? today : business.name}
      avatar={initials(profile?.full_name)}
      onAvatar={() => setMenu(true)}
      nav={nav}
      active={active}
      base="studio/coach"
      footer={{ settings: 'settings', onSignOut: () => void signOut() }}
    >
      {trialNote}
      {body}
      <CoachAssistant business={business} />
      {menu && <WorkspaceMenu current="coach" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

/* ------------------------------------------------------------ 1-minute setup */
const weekdays = [tx('studio.coach.CoachShell.21'), tx('studio.coach.CoachShell.22'), tx('studio.coach.CoachShell.23'), tx('studio.coach.CoachShell.24'), tx('studio.coach.CoachShell.25'), tx('studio.coach.CoachShell.26'), tx('studio.coach.CoachShell.27')];
function nextWeekday(day: number, time: string) {
  const d = new Date();
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  let add = (day - d.getDay() + 7) % 7;
  if (add === 0 && d <= new Date()) add = 7;
  return addDays(d, add);
}

function CoachSetup({ onCreated, onMenu }: { onCreated: (b: Business) => void; onMenu: () => void }) {
  const { profile, session } = useAuth();
  const [step, setStep] = useState(1);
  // the sport picked at sign-up, if any; otherwise the coach picks one here (required)
  const [sport, setSport] = useState<CoachSport | null>(() => signupSport(session));
  const [name, setName] = useState(profile?.full_name ? tx('studio.coach.CoachShell.28', { v0: profile.full_name }) : '');
  const [f, setF] = useState({ title: tx('studio.coach.CoachShell.29'), day: 1, time: '17:00', venue: '', venueLink: '', capacity: 8, minutes: 60, weeks: 8 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // optional coupon: a trial coupon (VIPCO) gives two months instead of one
  const [coupon, setCoupon] = useState('');
  const [couponDays, setCouponDays] = useState<number | null>(null);
  const [couponError, setCouponError] = useState('');
  const next = async () => {
    setCouponError('');
    setCouponDays(null);
    if (coupon.trim()) {
      setBusy(true);
      try {
        const c = await checkCoupon(coupon);
        setCouponDays(c.trial_days ?? null);
      } catch (e) {
        const m = (e as { message?: string })?.message ?? '';
        // before the trial SQL runs the check does not exist: the code is still tried after the business is saved
        if (/coupon/.test(m)) { setCouponError(friendly(e)); setBusy(false); return; }
      }
      setBusy(false);
    }
    setStep(2);
  };
  const trialText = couponDays && couponDays >= 60 ? tx('studio.coach.CoachShell.30') : couponDays ? tx('studio.coach.CoachShell.31', { v0: couponDays }) : tx('studio.coach.CoachShell.32');

  const finish = async (withSession: boolean) => {
    if (busy) return;
    if (withSession && (!f.title.trim() || !joinVenue(f.venue, f.venueLink))) {
      setError(tx('studio.coach.CoachShell.33'));
      return;
    }
    const badLink = withSession ? linkError(f.venueLink, f.venue) : '';
    if (badLink) return setError(badLink);
    setBusy(true);
    setError('');
    try {
      const b = await createBusiness(name, sport ?? 'football');
      if (coupon.trim()) await applyCoupon(b.id, coupon).catch(() => undefined);
      if (withSession) {
        const start = nextWeekday(f.day, f.time);
        for (let w = 0; w < f.weeks; w++) {
          const s = addDays(start, 7 * w);
          await createSession({
            business_id: b.id, group_id: null, title: f.title.trim(), venue: joinVenue(f.venue, f.venueLink), capacity: f.capacity,
            starts_at: s.toISOString(), ends_at: new Date(s.getTime() + f.minutes * 60000).toISOString(),
          });
        }
      }
      onCreated(b);
    } catch {
      setError(tx('studio.coach.CoachShell.34'));
      setBusy(false);
    }
  };

  if (step === 1)
    return (
      // never a dead end: back to the role choice (not #studio, which would land here again) and the menu
      <Flow back="#studio/start" label={tx('studio.coach.CoachShell.35')} right={<button type="button" className="st-btn plain" onClick={onMenu}>{tx('studio.coach.CoachShell.12')}</button>}>
        <div className="st-steps"><i style={{ width: '50%' }} /></div>
        {isClubOnly(profile?.account_types) && (
          <div className="st-card" role="note" style={{ display: 'grid', gap: 8 }}>
            <b>{tx('studio.coach.CoachShell.36')}</b>
            <span className="st-mut">{tx('studio.coach.CoachShell.37')}</span>
            <a className="st-btn" href="#club">{tx('studio.coach.CoachShell.38')}</a>
          </div>
        )}
        <h1>{tx('studio.coach.CoachShell.39')}</h1>
        <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>{tx('studio.coach.CoachShell.40')}</p>
        <div className="st-form">
          <span style={{ fontWeight: 700 }}>{tx('studio.coach.CoachShell.41')}</span>
          <SportCards value={sport} onChange={setSport} />
          <label>{tx('studio.coach.CoachShell.42')}<input maxLength={120} placeholder={tx('studio.coach.CoachShell.43')} value={name} onChange={(e) => setName(e.target.value)} /></label>
          {!LAUNCH_FREE && <label>{tx('studio.coach.CoachShell.44')}<input value={coupon} onChange={(e) => { setCoupon(e.target.value); setCouponError(''); }} dir="ltr" autoCapitalize="none" autoComplete="off" maxLength={32} placeholder={tx('studio.coach.CoachShell.45')} /></label>}
        </div>
        <p className="st-mut" style={{ margin: 0 }}>{LAUNCH_FREE ? tx('studio.coach.CoachShell.46') : tx('studio.coach.CoachShell.47')}</p>
        <ErrorLine text={couponError} />
        <span className="fill" />
        <button type="button" className="st-btn big" disabled={!name.trim() || !sport || busy} onClick={() => void next()}>{busy ? tx('studio.coach.CoachShell.48') : tx('studio.coach.CoachShell.49')}</button>
      </Flow>
    );

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  return (
    <Flow back="#studio/coach" label={tx('studio.coach.CoachShell.50')} right={<button type="button" className="st-btn plain" onClick={() => setStep(1)}>{tx('studio.coach.CoachShell.51')}</button>}>
      <div className="st-steps"><i style={{ width: '100%' }} /></div>
      <h1>{tx('studio.coach.CoachShell.52')}</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>{tx('studio.coach.CoachShell.53')}</p>
      <div className="st-sheet">
        <label className="r"><span>{tx('studio.coach.CoachShell.54')}</span><input maxLength={120} value={f.title} onChange={set('title')} /></label>
        <label className="r"><span>{tx('studio.coach.CoachShell.55')}</span>
          <select value={f.day} onChange={set('day')}>{weekdays.map((d, i) => <option key={d} value={i}>{tx('studio.coach.CoachShell.56')}{' '}{d}</option>)}</select>
        </label>
        <label className="r"><span>{tx('studio.coach.CoachShell.57')}</span><input type="time" value={f.time} onChange={set('time')} /></label>
        <VenueFields row text={f.venue} link={f.venueLink} placeholder={tx('studio.coach.CoachShell.58')}
          onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
        <label className="r"><span>{tx('studio.coach.CoachShell.59')}</span><input type="number" inputMode="numeric" min={1} max={200} value={f.capacity} onChange={set('capacity')} /></label>
        <label className="r"><span>{tx('studio.coach.CoachShell.60')}</span>
          <select value={f.minutes} onChange={set('minutes')}>{[45, 60, 75, 90].map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.CoachShell.61')}</option>)}</select>
        </label>
        <label className="r"><span>{tx('studio.coach.CoachShell.62')}</span>
          <select value={f.weeks} onChange={set('weeks')}>{[4, 8, 12].map((n) => <option key={n} value={n}>{n}{' '}{tx('studio.coach.CoachShell.63')}</option>)}</select>
        </label>
      </div>
      <p className="st-mut" style={{ margin: 0 }}>{LAUNCH_FREE ? tx('studio.coach.CoachShell.46') : tx('studio.coach.CoachShell.64', { v0: trialText, v1: couponDays ? tx('studio.coach.CoachShell.223') : '' })}</p>
      <ErrorLine text={error} />
      <span className="fill" />
      <button type="button" className="st-btn big" disabled={busy} onClick={() => void finish(true)}>{busy ? tx('studio.coach.CoachShell.65') : tx('studio.coach.CoachShell.66')}</button>
      <button type="button" className="st-btn plain" disabled={busy} onClick={() => void finish(false)}>{tx('studio.coach.CoachShell.67')}</button>
    </Flow>
  );
}

function SportPrompt({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [sport, setSport] = useState<CoachSport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Flow label={tx('studio.coach.CoachShell.68')}>
      <h1>{tx('studio.coach.CoachShell.69')}</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>
        {tx('studio.coach.CoachShell.70')}
      </p>
      <SportCards value={sport} onChange={setSport} />
      <ErrorLine text={error} />
      <span className="fill" />
      <button type="button" className="st-btn big" disabled={!sport || busy} onClick={async () => {
        if (!sport) return;
        setBusy(true);
        setError('');
        try { onSaved(await updateBusiness(business.id, { sport })); } catch (x) { setError(friendly(x)); setBusy(false); }
      }}>{busy ? tx('studio.coach.CoachShell.71') : tx('studio.coach.CoachShell.72')}</button>
    </Flow>
  );
}

function CoachShare({ business }: { business: Business }) {
  const [link, setLink] = useState('');
  const [next, setNext] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    createInvite(business.id)
      .then((t) => setLink(`${siteBase()}#private-coach/join/${t}`))
      .catch(() => setError(tx('studio.coach.CoachShell.73')));
    sessionsBetween(business.id, new Date(), addDays(new Date(), 30)).then((s) => setNext(s.find((x) => x.status === 'scheduled') ?? null)).catch(() => undefined);
  }, [business.id]);
  const text = tx('studio.coach.CoachShell.74', { v0: business.name, v1: link });
  return (
    <Flow back="#studio/coach" label={tx('studio.coach.CoachShell.75')}>
      <span style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--st-vio-soft)', color: 'var(--st-vio)', display: 'grid', placeItems: 'center' }}><Icon name="check" size={28} /></span>
      <h1>{tx('studio.coach.CoachShell.76')}</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>{tx('studio.coach.CoachShell.77')}</p>
      <small className="st-mut" style={{ fontWeight: 700 }}>{tx('studio.coach.CoachShell.78')}</small>
      <div className="st-card" style={{ display: 'grid', gap: 12, border: '1px solid var(--st-line)' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="st-jersey lg" style={{ borderRadius: 14 }}>{initials(business.name)}</span>
          <div style={{ display: 'grid' }}><b style={{ fontSize: 17 }}>{business.name}</b><span className="st-mut">{sportLabelOf(business.sport)}</span></div>
        </div>
        {next && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--st-bg)', borderRadius: 14, padding: '12px 14px', gap: 10 }}>
            <div style={{ display: 'grid' }}><b>{fmtDay(next.starts_at)} · {fmtTime(next.starts_at)}</b><span className="st-mut">{next.title} · {next.capacity}{' '}{tx('studio.coach.CoachShell.59')}</span></div>
            <span className="st-tag" style={{ background: 'var(--st-vio-fill)', color: '#fff', padding: '8px 14px' }}>{tx('studio.coach.CoachShell.79')}</span>
          </div>
        )}
      </div>
      <ErrorLine text={error} />
      <span className="fill" />
      <a className="st-btn big" aria-disabled={!link} href={link ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined} target="_blank" rel="noreferrer">
        <Icon name="whatsapp" size={22} />{' '}{tx('studio.coach.CoachShell.80')}
      </a>
      <button type="button" className="st-btn line" disabled={!link} onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}>
        {copied ? tx('studio.coach.CoachShell.81') : tx('studio.coach.CoachShell.82')}
      </button>
      <a className="st-btn plain" href="#studio/coach">{tx('studio.coach.CoachShell.83')}</a>
    </Flow>
  );
}

/* ------------------------------------------------------------ data window */
function useWindowData(business: string, fromDays: number, toDays: number) {
  const [data, setData] = useState<{ sessions: Session[]; bookings: Booking[]; trainees: Trainee[] } | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let live = true;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    (async () => {
      const sessions = await sessionsBetween(business, addDays(now, fromDays), addDays(now, toDays));
      const [bookings, trainees] = await Promise.all([bookingsFor(business, sessions.map((s) => s.id)), roster(business)]);
      if (live) setData({ sessions, bookings, trainees });
    })().catch(() => live && setError(tx('studio.coach.CoachShell.84')));
    return () => {
      live = false;
    };
  }, [business, fromDays, toDays, rev]);
  return { data, error, reload: useCallback(() => setRev((r) => r + 1), []) };
}


/* ------------------------------------------------------------ calendar */
function useWeekData(business: string, start: Date, rev: number) {
  const [data, setData] = useState<{ sessions: Session[]; bookings: Booking[]; games: TraineeGame[]; club: StaffSession[] } | null>(null);
  useEffect(() => {
    let live = true;
    // keep the current week on screen while it reloads (the board keeps its picked day)
    (async () => {
      // trainees' team games, only where the family shares them; before the SQL runs there are none
      const games = traineeGames(business, start, addDays(start, 7)).catch(() => [] as TraineeGame[]);
      // sessions at clubs where this coach is on the staff: one calendar for everything
      const club = staffSessions(null, start, addDays(start, 7)).catch(() => [] as StaffSession[]);
      const sessions = await sessionsBetween(business, start, addDays(start, 7));
      const bookings = await bookingsFor(business, sessions.map((s) => s.id));
      if (live) setData({ sessions, bookings, games: await games, club: await club });
    })().catch(() => live && setData({ sessions: [], bookings: [], games: [], club: [] }));
    return () => { live = false; };
  }, [business, start, rev]);
  return data;
}

export type CalView = 'day' | 'week' | 'month' | 'list';
const calViews: [CalView, string][] = [['day', tx('studio.coach.CoachShell.55')], ['week', tx('studio.coach.CoachShell.85')], ['month', tx('studio.coach.CoachShell.32')], ['list', tx('studio.coach.CoachShell.86')]];
const VIEW_KEY = 'iplays.studio.calView';
function savedView(): CalView {
  try { const v = localStorage.getItem(VIEW_KEY) as CalView | null; return v && calViews.some(([k]) => k === v) ? v : 'week'; } catch { return 'week'; }
}

/** One calendar: day, week, month and list views, a "today" button, and every session action. */
function CoachCalendar({ business, openNew, initial }: { business: Business; openNew: boolean; initial?: CalView }) {
  const { data, error, reload } = useWindowData(business.id, -7, 42);
  const [grp, setGrp] = useState<Group[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(openNew);
  const [copyOf, setCopyOf] = useState<Session | null>(null);
  const [slot, setSlot] = useState<Date | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  useEffect(() => { staffList(business.id).then((r) => setStaff(r?.staff ?? [])).catch(() => undefined); }, [business.id]);
  const coachName = (id?: string | null) => (id ? staff.find((m) => m.user_id === id)?.name ?? '' : '');
  const [view, setViewState] = useState<CalView>(() => initial ?? savedView());
  const setView = (v: CalView) => { setViewState(v); setOpen(null); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  useEffect(() => { if (initial) setViewState(initial); }, [initial]);
  const [start, setStart] = useState(() => startOfWeek());
  const [day, setDay] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [rev, setRev] = useState(0);
  const week = useWeekData(business.id, start, rev);
  const reloadAll = useCallback(() => { reload(); setRev((r) => r + 1); }, [reload]);
  useEffect(() => {
    loadGroups(business.id).then(setGrp).catch(() => undefined);
  }, [business.id]);
  if (error) return <ErrorLine text={error} />;
  if (!data) return <Loading />;
  const goToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); setDay(d); setStart(startOfWeek()); setOpen(null); };
  const seg = (
    <div className="st-cal-bar">
      <div className="st-seg" role="tablist" aria-label={tx('studio.coach.CoachShell.87')}>
        {calViews.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      <button type="button" className="st-btn line" onClick={goToday}>{tx('studio.coach.CoachShell.88')}</button>
    </div>
  );
  const newBtn = !adding && !copyOf && <button type="button" className="st-btn big" onClick={() => setAdding(true)}><Icon name="plus" size={20} />{' '}{tx('studio.coach.CoachShell.89')}</button>;
  const newForm = (adding || copyOf) && (
    <NewSession key={copyOf?.id ?? 'new'} business={business} groups={grp} copy={copyOf ?? undefined}
      onClose={() => { setAdding(false); setCopyOf(null); }} onCreated={reloadAll} />
  );
  const onCopy = (x: Session) => { setOpen(null); setCopyOf(x); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  if (view === 'day' || view === 'month') {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {newBtn}
        {newForm}
        {seg}
        {view === 'day'
          ? <DayAgenda business={business} day={day} onDay={setDay} rev={rev} onChanged={reloadAll} onCopy={onCopy} coachName={coachName} />
          : <MonthBoard business={business} day={day} onDay={(d) => { setDay(d); setView('day'); }} onMonth={setDay} rev={rev} />}
      </div>
    );
  }
  if (view === 'week') {
    const wb = (id: string) => (week?.bookings ?? []).filter((b) => b.session_id === id && b.status === 'booked').length;
    const picked = week?.sessions.find((s) => s.id === open);
    const game = week?.games.find((g) => 'g' + g.id + g.player_id === open);
    const clubSession = week?.club.find((c) => 'c' + c.id === open);
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        {newBtn}
        {newForm}
        {seg}
        {!week ? <Loading /> : (
          <TimeGrid start={start} onStart={(d) => { setStart(d); setOpen(null); }} onPick={setOpen} onSlot={setSlot} emptyText={tx('studio.coach.CoachShell.90')}
            items={[
              ...week.sessions.map((s) => ({
                id: s.id, at: s.starts_at, end: s.ends_at, title: s.title, kind: 'solo' as const, fixed: !!s.series_id, cancelled: s.status === 'cancelled',
                sub: [`${wb(s.id)}/${s.capacity}`, venueText(s.venue), coachName(s.coach_user_id)].filter(Boolean).join(' · '),
              })),
              ...week.games.map((g) => ({
                id: 'g' + g.id + g.player_id, at: g.starts_at, title: tx('studio.coach.CoachShell.91', { v0: g.first_name }), kind: 'game' as const, cancelled: g.canceled,
                sub: tx('studio.coach.CoachShell.92', { v0: g.opponent, v1: g.team_name, v2: g.time_known ? '' : tx('studio.coach.CoachShell.224') }),
              })),
              ...week.club.map((c) => ({
                id: 'c' + c.id, at: c.starts_at, end: c.ends_at, title: `${c.business_name} · ${c.title}`, kind: 'own' as const,
                cancelled: c.status === 'cancelled', sub: venueText(c.venue),
              })),
            ]} />
        )}
        {slot && (
          <Sheet title={tx('studio.coach.CoachShell.89')} onClose={() => setSlot(null)}>
            <NewSession bare at={slot} business={business} groups={grp} onClose={() => setSlot(null)} onCreated={reloadAll} />
          </Sheet>
        )}
        {clubSession && (
          <Sheet title={`${fmtDay(clubSession.starts_at)} · ${fmtTime(clubSession.starts_at)} · ${clubSession.title}`} onClose={() => setOpen(null)}>
            <span className="st-kind own" style={{ justifySelf: 'start' }}><Icon name="shield" size={13} />{' '}{tx('studio.coach.CoachShell.93')}{' '}{clubSession.business_name}</span>
            <span className="st-mut">{venueText(clubSession.venue)} · {clubSession.booked}/{clubSession.capacity}{' '}{tx('studio.coach.CoachShell.94')}</span>
            <WazeButton venue={clubSession.venue} />
            {clubSession.status === 'cancelled' && <span className="st-tag red" style={{ justifySelf: 'start' }}>{tx('studio.coach.CoachShell.95')}</span>}
            <a className="st-btn" style={{ justifySelf: 'start' }} href={`#studio/club/${clubSession.business_id}/calendar`}>{tx('studio.coach.CoachShell.96')}</a>
          </Sheet>
        )}
        {game && (
          <Sheet title={tx('studio.coach.CoachShell.97', { v0: game.first_name, v1: game.last_name })} onClose={() => setOpen(null)}>
            <b>{fmtDay(game.starts_at)} · {game.time_known ? fmtTime(game.starts_at) : tx('studio.coach.CoachShell.98')}</b>
            <span className="st-mut">{game.team_name} {game.home ? tx('studio.coach.CoachShell.99') : tx('studio.coach.CoachShell.100')}{' '}{tx('studio.coach.CoachShell.101')}{' '}{game.opponent}{game.venue ? ` · ${venueText(game.venue)}` : ''}</span>
            <WazeButton venue={game.venue} />
            <small className="st-mut">{tx('studio.coach.CoachShell.102')}</small>
          </Sheet>
        )}
        {picked && (
          <Sheet title={<>{fmtDay(picked.starts_at)} · {fmtTime(picked.starts_at)} · {picked.title}{picked.series_id && <span className="st-tag gold" style={{ marginInlineStart: 6 }}>{tx('studio.coach.CoachShell.103')}</span>}</>} onClose={() => setOpen(null)}>
            {picked.status === 'scheduled' ? <SessionPanel key={picked.id} businessId={business.id} session={picked} onChanged={reloadAll} onCopy={onCopy} /> : (
              <>
                <span className="st-tag red" style={{ justifySelf: 'start' }}>{tx('studio.coach.CoachShell.95')}</span>
                <DeleteSession session={picked} onDone={() => { setOpen(null); reloadAll(); }} />
              </>
            )}
          </Sheet>
        )}
      </div>
    );
  }
  const byDay = new Map<string, Session[]>();
  data.sessions.forEach((s) => {
    const k = new Date(s.starts_at).toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  });
  const booked = (id: string) => data.bookings.filter((b) => b.session_id === id && b.status === 'booked').length;
  return (
    <div className="st-cols">
      <div>
        {newBtn}
        {newForm}
        {seg}
        {byDay.size === 0 && <Empty>{tx('studio.coach.CoachShell.104')}</Empty>}
        {[...byDay.entries()].map(([k, list]) => (
          <section key={k} className="st-card">
            <h2>{sameDay(new Date(list[0].starts_at), new Date()) ? tx('studio.coach.CoachShell.88') : fmtDay(list[0].starts_at)}</h2>
            {list.map((s) => {
              const n = booked(s.id);
              return (
                <div key={s.id}>
                  <button type="button" className="st-row" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'start' }}
                    onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                    <b className="st-num" style={{ fontSize: 20 }}>{fmtTime(s.starts_at)}</b>
                    <span className="grow" style={{ display: 'grid' }}>
                      <span style={{ fontWeight: 600 }}>{s.title}{s.series_id && <span className="st-tag gold" style={{ marginInlineStart: 6 }}>{tx('studio.coach.CoachShell.103')}</span>}</span>
                      <span className="st-mut">{venueText(s.venue)}</span>
                    </span>
                    {s.status === 'cancelled' ? <span className="st-tag red">{tx('studio.coach.CoachShell.95')}</span> : <span className={n >= s.capacity ? 'st-tag gold' : 'st-tag'}>{n}/{s.capacity}</span>}
                  </button>
                  {open === s.id && s.status === 'scheduled' && <SessionPanel businessId={business.id} session={s} onChanged={reloadAll} onCopy={onCopy} />}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

/** Sessions of one day with every detail; tap one for attendance, edit, cancel, duplicate and the rest. */
function DayAgenda({ business, day, onDay, rev, onChanged, onCopy, coachName }: {
  business: Business; day: Date; onDay: (d: Date) => void; rev: number; onChanged: () => void; onCopy: (s: Session) => void; coachName: (id?: string | null) => string;
}) {
  const [d, setD] = useState<{ sessions: Session[]; bookings: Booking[]; plans: Map<string, string> } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setD(null);
    (async () => {
      const sessions = await sessionsBetween(business.id, day, addDays(day, 1));
      const [bookings, links] = await Promise.all([
        bookingsFor(business.id, sessions.map((x) => x.id)),
        sessionPlanLinks(business.id, day, addDays(day, 1)).catch(() => [] as SessionPlanLink[]),
      ]);
      if (live) setD({ sessions, bookings, plans: new Map(links.map((l) => [l.session_id, l.snapshot?.title ?? ''])) });
    })().catch(() => live && setD({ sessions: [], bookings: [], plans: new Map() }));
    return () => { live = false; };
  }, [business.id, day, rev]);
  const isToday = sameDay(day, new Date());
  const label = day.toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.coach.CoachShell.105', { v0: label })}>
      <div className="st-daybar">
        <button type="button" className="st-bell" aria-label={tx('studio.coach.CoachShell.106')} onClick={() => onDay(addDays(day, -1))}><Icon name="chevron" size={20} className="st-flip" /></button>
        <b>{isToday ? tx('studio.coach.CoachShell.107', { v0: label }) : label}</b>
        <button type="button" className="st-bell" aria-label={tx('studio.coach.CoachShell.108')} onClick={() => onDay(addDays(day, 1))}><Icon name="chevron" size={20} /></button>
      </div>
      {!d ? <Loading /> : d.sessions.length === 0 ? <Empty>{tx('studio.coach.CoachShell.109')}</Empty> : d.sessions.map((x) => {
        const n = d.bookings.filter((b) => b.session_id === x.id && b.status === 'booked').length;
        const mins = Math.round((new Date(x.ends_at).getTime() - new Date(x.starts_at).getTime()) / 60000);
        const past = new Date(x.ends_at) < new Date();
        const plan = d.plans.get(x.id);
        const coach = coachName(x.coach_user_id);
        return (
          <div key={x.id} className="st-session">
            <button type="button" className="st-session-head" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
              <span className="t"><b className="st-num">{fmtTime(x.starts_at)}</b><small>{mins}{' '}{tx('studio.coach.CoachShell.61')}</small></span>
              <span className="grow">
                <b>{x.title}</b>
                <span className="st-mut"><Icon name="pin" size={13} /> {venueText(x.venue)}{coach ? ` · ${coach}` : ''}</span>
                <span className="tags">
                  <span className="st-tag muted">{x.capacity === 1 ? tx('studio.coach.CoachShell.110') : tx('studio.coach.CoachShell.111')}</span>
                  {x.series_id && <span className="st-tag gold">{tx('studio.coach.CoachShell.103')}</span>}
                  {plan ? <span className="st-tag sky"><Icon name="clipboard" size={12} /> {plan}</span> : <span className="st-tag muted">{tx('studio.coach.CoachShell.112')}</span>}
                </span>
              </span>
              <span className="side">
                {x.status === 'cancelled' ? <span className="st-tag red">{tx('studio.coach.CoachShell.95')}</span> : past ? <span className="st-tag muted">{tx('studio.coach.CoachShell.113')}</span> : <span className="st-tag sky">{tx('studio.coach.CoachShell.114')}</span>}
                {x.status !== 'cancelled' && <span className="st-k">{n}/{x.capacity}{' '}{tx('studio.coach.CoachShell.115')}{' '}{Math.max(0, x.capacity - n)}{' '}{tx('studio.coach.CoachShell.116')}</span>}
              </span>
            </button>
            {open === x.id && (x.status === 'scheduled'
              ? <SessionPanel businessId={business.id} session={x} onChanged={onChanged} onCopy={onCopy} />
              : <DeleteSession session={x} onDone={onChanged} />)}
          </div>
        );
      })}
    </section>
  );
}

/** A month at a glance: how many sessions each day; tap a day to open it. */
function MonthBoard({ business, day, onDay, onMonth, rev }: { business: Business; day: Date; onDay: (d: Date) => void; onMonth: (d: Date) => void; rev: number }) {
  const first = new Date(day.getFullYear(), day.getMonth(), 1);
  const gridStart = addDays(first, -first.getDay());
  const [list, setList] = useState<Session[] | null>(null);
  useEffect(() => {
    let live = true;
    setList(null);
    sessionsBetween(business.id, gridStart, addDays(gridStart, 42)).then((x) => live && setList(x)).catch(() => live && setList([]));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business.id, first.getTime(), rev]);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const title = first.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.coach.CoachShell.117', { v0: title })}>
      <div className="st-daybar">
        <button type="button" className="st-bell" aria-label={tx('studio.coach.CoachShell.118')} onClick={() => onMonth(new Date(first.getFullYear(), first.getMonth() - 1, 1))}><Icon name="chevron" size={20} className="st-flip" /></button>
        <b>{title}</b>
        <button type="button" className="st-bell" aria-label={tx('studio.coach.CoachShell.119')} onClick={() => onMonth(new Date(first.getFullYear(), first.getMonth() + 1, 1))}><Icon name="chevron" size={20} /></button>
      </div>
      {!list ? <Loading /> : (
        <div className="st-month" role="grid">
          {[tx('studio.coach.CoachShell.120'), tx('studio.coach.CoachShell.121'), tx('studio.coach.CoachShell.122'), tx('studio.coach.CoachShell.123'), tx('studio.coach.CoachShell.124'), tx('studio.coach.CoachShell.125'), tx('studio.coach.CoachShell.126')].map((w) => <span key={w} className="wd" role="columnheader">{w}</span>)}
          {cells.map((c) => {
            const items = list.filter((x) => sameDay(new Date(x.starts_at), c));
            const on = items.filter((x) => x.status === 'scheduled');
            const out = c.getMonth() !== first.getMonth();
            const today = sameDay(c, new Date());
            return (
              <button key={c.toISOString()} type="button" role="gridcell" className={['d', out ? 'out' : '', today ? 'today' : '', on.length ? 'has' : ''].join(' ')}
                aria-label={tx('studio.coach.CoachShell.127', { v0: c.toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'long' }), v1: on.length })} onClick={() => onDay(c)}>
                <span className="n">{c.getDate()}</span>
                {on.slice(0, 2).map((x) => <span key={x.id} className="ev">{fmtTime(x.starts_at)} {x.title}</span>)}
                {on.length > 2 && <span className="more">+{on.length - 2}</span>}
                {items.length > on.length && <span className="cx">{items.length - on.length}{' '}{tx('studio.coach.CoachShell.128')}</span>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function SessionPanel({ businessId, session, onChanged, onCopy }: { businessId: string; session: Session; onChanged: () => void; onCopy?: (s: Session) => void }) {
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<{ player_id: string; player_name: string; attendance: string }[] | null>(null);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [rides, setRides] = useState<RideNeed[]>([]);
  const [extras, setExtras] = useState<SessionExtras | null>(null);
  useEffect(() => {
    sessionExtras(session.id).then(setExtras).catch(() => undefined);
    attendance(session.id).then(setRows).catch(() => setError(tx('studio.coach.CoachShell.129')));
    sessionRides(session.id).then(setRides).catch(() => undefined);
  }, [session.id]);
  const started = new Date(session.starts_at) <= new Date();
  if (editing) return <EditSession session={session} booked={rows?.length ?? 0} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }} />;
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 16, padding: 12, margin: '4px 0 10px', display: 'grid', gap: 10 }}>
      <ErrorLine text={error} />
      <span className="st-row" style={{ alignItems: 'center', padding: 0 }}>
        <span className="st-mut grow" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="pin" size={15} />{venueText(session.venue)}</span>
        <WazeButton venue={session.venue} />
      </span>
      {session.price != null && <span className="st-mut">{tx('studio.coach.CoachShell.130')}{Number(session.price).toLocaleString(intlLocale())}</span>}
      {session.note !== undefined && session.status === 'scheduled' && <SessionNote session={session} onSaved={onChanged} />}
      <SessionCoach businessId={businessId} session={session} onChanged={onChanged} />
      <SessionPlan businessId={businessId} s={session} />
      {!rows ? <Loading /> : <span className="st-mut">{rows.length ? rows.map((r) => r.player_name.split(' ')[0]).join(', ') : tx('studio.coach.CoachShell.131')}</span>}
      {rows && !started && <SessionBook businessId={businessId} session={session} booked={rows}
        onChanged={() => { attendance(session.id).then(setRows).catch(() => undefined); sessionExtras(session.id).then(setExtras).catch(() => undefined); onChanged(); }} />}
      {extras && extras.waitlist.length > 0 && (
        <span className="st-mut">{tx('studio.coach.CoachShell.132')}{' '}{extras.waitlist.map((w, i) => `${i + 1}. ${w.first_name}`).join(' · ')}</span>
      )}
      {extras && extras.late.map((l) => (
        <div key={l.player_id} className="st-row" style={{ alignItems: 'center' }}>
          <span className="grow"><b>{l.first_name}</b> <span className="st-mut">{tx('studio.coach.CoachShell.133')}</span></span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={async () => {
            try { await waiveLateCancel(session.id, l.player_id); setExtras((o) => o && { ...o, late: o.late.filter((x) => x.player_id !== l.player_id) }); } catch (e) { setError(friendly(e)); }
          }}>{tx('studio.coach.CoachShell.134')}</button>
        </div>
      ))}
      {rides.length > 0 && (
        <span className="st-mut" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <Icon name="car" size={15} />{' '}{tx('studio.coach.CoachShell.135')}{' '}{rides.map((n) => `${n.first_name} (${rideDirLabel[n.direction]}, ${n.area}${n.taken ? tx('studio.coach.CoachShell.136') : ''})`).join(' · ')}
        </span>
      )}
      <div className="st-actions">
        <a className="st-btn" href={`#studio/coach/live/${session.id}`}>{tx('studio.coach.CoachShell.137')}</a>
        {started && <a className="st-btn ghost" href={`#studio/coach/report/${session.id}`}>{tx('studio.coach.CoachShell.138')}</a>}
        <button type="button" className="st-btn line" onClick={() => setEditing(true)}><Icon name="edit" size={16} />{' '}{tx('studio.coach.CoachShell.139')}</button>
        {onCopy && <button type="button" className="st-btn line" onClick={() => onCopy(session)}><Icon name="copy" size={16} />{' '}{tx('studio.coach.CoachShell.140')}</button>}
      </div>
      {!started && rows && <SessionRemind businessId={businessId} session={session} booked={rows.length} />}
      <SessionAlbums sessionId={session.id} />
      {session.series_id && <SeriesActions series={session.series_id} onChanged={onChanged} />}
      {rows && rows.length === 0 && !extras?.waitlist.length && <DeleteSession session={session} onDone={onChanged} />}
      {!started && (!cancelOpen ? (
        <button type="button" className="st-btn plain" onClick={() => setCancelOpen(true)}>{session.series_id ? tx('studio.coach.CoachShell.141') : tx('studio.coach.CoachShell.142')}</button>
      ) : (
        <div className="st-form">
          <label>{tx('studio.coach.CoachShell.143')}<input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                await cancelSession(session.id, reason.trim());
                onChanged();
              } catch (e) {
                setError(friendly(e));
              } finally {
                setBusy(false);
              }
            }}>{tx('studio.coach.CoachShell.144')}</button>
            <button type="button" className="st-btn plain" onClick={() => setCancelOpen(false)}>{tx('studio.coach.CoachShell.51')}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function NewSession({ business, groups, onClose, onCreated, at, bare, copy }: {
  business: Business; groups: Group[]; onClose: () => void; onCreated: () => void;
  /** duplicate this session: same details, a week later */
  copy?: Session;
  /** the hour tapped on the board */
  at?: Date;
  /** inside a sheet: no card and no heading */
  bare?: boolean;
}) {
  const cs = copy ? new Date(new Date(copy.starts_at).getTime() + 7 * 86400000) : null;
  const [f, setF] = useState(copy && cs ? {
    title: copy.title, group: copy.group_id ?? '', date: dateInput(cs), time: timeInput(cs),
    minutes: Math.round((new Date(copy.ends_at).getTime() - new Date(copy.starts_at).getTime()) / 60000),
    venue: splitVenue(copy.venue).text, venueLink: splitVenue(copy.venue).link, capacity: copy.capacity, weeks: 1,
    price: copy.price != null ? String(copy.price) : '', note: copy.note ?? '',
  } : {
    title: '', group: '', date: dateInput(at ?? addDays(new Date(), 1)), time: at ? timeInput(at) : '17:00', minutes: business.default_minutes ?? 60, venue: splitVenue(business.default_venue).text, venueLink: splitVenue(business.default_venue).link, capacity: 8, weeks: 1,
    price: business.default_price != null ? String(business.default_price) : '', note: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [players, setPlayers] = useState<Trainee[]>([]);
  const [fixed, setFixed] = useState<string[]>([]);
  useEffect(() => {
    roster(business.id).then(setPlayers).catch(() => undefined);
  }, [business.id]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  const toggle = (id: string) => setFixed((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const form = (
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const start = new Date(`${f.date}T${f.time}`);
        if (!f.title.trim() || !joinVenue(f.venue, f.venueLink) || !Number.isFinite(start.getTime()) || f.capacity < 1 || f.capacity > 200) {
          setError(tx('studio.coach.CoachShell.145'));
          return;
        }
        const badLink = linkError(f.venueLink, f.venue);
        if (badLink) {
          setError(badLink);
          return;
        }
        const venue = joinVenue(f.venue, f.venueLink);
        const price = parsePrice(f.price);
        if (price === undefined) {
          setError(tx('studio.coach.CoachShell.146'));
          return;
        }
        if (fixed.length > f.capacity) {
          setError(tx('studio.coach.CoachShell.147'));
          return;
        }
        setBusy(true);
        try {
          if (f.weeks > 1) {
            await createSeries({
              business: business.id, title: f.title.trim(), first: start.toISOString(), minutes: f.minutes, venue,
              capacity: f.capacity, price, weeks: f.weeks, group: f.group || null, players: fixed,
            });
          } else {
            await createSession({
              business_id: business.id, group_id: f.group || null, title: f.title.trim(), venue, capacity: f.capacity, price,
              starts_at: start.toISOString(), ends_at: new Date(start.getTime() + f.minutes * 60000).toISOString(),
              ...(f.note.trim() ? { note: f.note.trim().slice(0, 300) } : {}),
            });
          }
          onCreated();
          onClose();
        } catch (x) {
          setError(friendly(x) === tx('studio.data.109') ? tx('studio.coach.CoachShell.148') : friendly(x));
          setBusy(false);
        }
      }}>
        {copy && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{tx('studio.coach.CoachShell.149')}{copy.title}{tx('studio.coach.CoachShell.150')}</span>}
        <div className="st-seg" role="radiogroup" aria-label={tx('studio.coach.CoachShell.151')}>
          <button type="button" role="radio" aria-checked={f.capacity === 1} className={f.capacity === 1 ? 'on' : ''} onClick={() => setF((o) => ({ ...o, capacity: 1 }))}>{tx('studio.coach.CoachShell.152')}</button>
          <button type="button" role="radio" aria-checked={f.capacity > 1} className={f.capacity > 1 ? 'on' : ''} onClick={() => setF((o) => ({ ...o, capacity: o.capacity > 1 ? o.capacity : 8 }))}>{tx('studio.coach.CoachShell.153')}</button>
        </div>
        <label>{tx('studio.coach.CoachShell.154')}<input autoFocus maxLength={120} placeholder={f.capacity === 1 ? tx('studio.coach.CoachShell.152') : tx('studio.coach.CoachShell.155')} value={f.title} onChange={set('title')} /></label>
        <div className="st-grid2">
          <label>{tx('studio.coach.CoachShell.156')}<input type="date" value={f.date} onChange={set('date')} /></label>
          <label>{tx('studio.coach.CoachShell.57')}<input type="time" value={f.time} onChange={set('time')} /></label>
        </div>
        <VenueFields text={f.venue} link={f.venueLink} placeholder={tx('studio.coach.CoachShell.157')}
          onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
        <div className="st-grid2">
          <label>{tx('studio.coach.CoachShell.158')}<input type="number" inputMode="numeric" min={1} max={200} value={f.capacity} onChange={set('capacity')} /></label>
          <label>{tx('studio.coach.CoachShell.60')}<select value={f.minutes} onChange={set('minutes')}>{minuteChoices(f.minutes).map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.CoachShell.61')}</option>)}</select></label>
        </div>
        <small className="st-mut">{tx('studio.coach.CoachShell.159')}</small>
        <div className="st-grid2">
          <label>{tx('studio.coach.CoachShell.160')}<input inputMode="decimal" placeholder="150" value={f.price} onChange={set('price')} /></label>
          <label>{tx('studio.coach.CoachShell.161')}<select value={f.weeks} onChange={set('weeks')}>{[1, 4, 8, 12, 26].map((n) => <option key={n} value={n}>{n === 1 ? tx('studio.coach.CoachShell.162') : n === 26 ? tx('studio.coach.CoachShell.163') : tx('studio.coach.CoachShell.164', { v0: n })}</option>)}</select></label>
        </div>
        {f.weeks === 1 && (
          <label>{tx('studio.coach.CoachShell.165')}<input maxLength={300} placeholder={tx('studio.coach.CoachShell.166')} value={f.note} onChange={set('note')} /></label>
        )}
        {f.weeks > 1 && players.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 14 }}>{tx('studio.coach.CoachShell.167')}</b>
            <span className="st-mut">{tx('studio.coach.CoachShell.168')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 180, overflow: 'auto' }}>
              {players.map((p) => (
                <button key={p.player_id} type="button" className={fixed.includes(p.player_id) ? 'st-toggle on' : 'st-toggle'} aria-pressed={fixed.includes(p.player_id)} onClick={() => toggle(p.player_id)}>
                  {p.first_name} {p.last_name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="st-grid2">
          {groups.length > 0 && (
            <label>{tx('studio.coach.CoachShell.169')}<select value={f.group} onChange={set('group')}><option value="">{tx('studio.coach.CoachShell.170')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          )}
        </div>
        <div className="st-actions">
          <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.CoachShell.65') : tx('studio.coach.CoachShell.171')}</button>
          <button type="button" className="st-btn plain" onClick={onClose}>{tx('studio.coach.CoachShell.172')}</button>
        </div>
        <ErrorLine text={error} />
      </form>
  );
  return bare ? form : <section className="st-card"><h2>{copy ? tx('studio.coach.CoachShell.173') : tx('studio.coach.CoachShell.89')}</h2>{form}</section>;
}

/** The coach books a trainee by hand (e.g. a parent asked on the phone), or takes one off. The family is told. */
function SessionBook({ businessId, session, booked, onChanged }: {
  businessId: string; session: Session; booked: { player_id: string; player_name: string }[]; onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<Trainee[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [drop, setDrop] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => { if (open && !players) roster(businessId).then(setPlayers).catch(() => setPlayers([])); }, [open, players, businessId]);
  const run = async (player: string, on: boolean, name: string) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await coachBook(session.id, player, on);
      setDrop(null);
      setDone(on ? tx('studio.coach.CoachShell.174', { v0: name }) : tx('studio.coach.CoachShell.175', { v0: name }));
      setPick('');
      onChanged();
    } catch (x) {
      const m = String((x as { message?: string })?.message ?? x);
      setError(/studio_coach_book|PGRST202|Could not find the function/.test(m) ? tx('studio.coach.CoachShell.176') : friendly(x));
    } finally { setBusy(false); }
  };
  if (!open) {
    return (
      <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} />{' '}{tx('studio.coach.CoachShell.177')}
      </button>
    );
  }
  const ids = new Set(booked.map((b) => b.player_id));
  const free = (players ?? []).filter((p) => !ids.has(p.player_id));
  const full = booked.length >= session.capacity;
  return (
    <div className="st-form" style={{ display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 14 }}>{tx('studio.coach.CoachShell.177')}</b>
      {!players ? <Loading /> : full ? <span className="st-mut">{tx('studio.coach.CoachShell.178')}{booked.length}/{session.capacity}{tx('studio.coach.CoachShell.179')}</span> : free.length === 0 ? (
        <span className="st-mut">{tx('studio.coach.CoachShell.180')}</span>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
          <label className="grow" style={{ minWidth: 160 }}>{tx('studio.coach.CoachShell.181')}
            <select value={pick} disabled={busy} onChange={(e) => setPick(e.target.value)}>
              <option value="">{tx('studio.coach.CoachShell.182')}</option>
              {free.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
            </select>
          </label>
          <button type="button" className="st-btn" disabled={busy || !pick} onClick={() => {
            const p = free.find((x) => x.player_id === pick);
            if (p) void run(p.player_id, true, p.first_name);
          }}>{busy ? tx('studio.coach.CoachShell.183') : tx('studio.coach.CoachShell.184')}</button>
        </div>
      )}
      {booked.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {booked.map((b) => {
            const first = b.player_name.split(' ')[0];
            return (
              <button key={b.player_id} type="button" className="st-toggle on" disabled={busy} aria-label={tx('studio.coach.CoachShell.185', { v0: first })}
                onClick={() => setDrop({ id: b.player_id, name: first })}>{first} ✕</button>
            );
          })}
        </div>
      )}
      {drop && (
        <div className="st-row" style={{ alignItems: 'center', gap: 8 }}>
          <span className="grow">{tx('studio.coach.CoachShell.186')}{' '}{drop.name}{' '}{tx('studio.coach.CoachShell.187')}</span>
          <button type="button" className="st-btn" disabled={busy} onClick={() => void run(drop.id, false, drop.name)}>{tx('studio.coach.CoachShell.188')}</button>
          <button type="button" className="st-btn plain" disabled={busy} onClick={() => setDrop(null)}>{tx('studio.coach.CoachShell.189')}</button>
        </div>
      )}
      {done && <span className="st-mut" role="status">{done}</span>}
      <ErrorLine text={error} />
      <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }} onClick={() => { setOpen(false); setDone(''); setError(''); }}>{tx('studio.coach.CoachShell.190')}</button>
    </div>
  );
}

/** Which coach runs the session: the owner, or a coach on the club's staff (shown once there is staff). */
function SessionCoach({ businessId, session, onChanged }: { businessId: string; session: Session; onChanged: () => void }) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [value, setValue] = useState(session.coach_user_id ?? '');
  const [all, setAll] = useState(!!session.series_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => { staffList(businessId).then((r) => setStaff(r?.staff ?? [])).catch(() => setStaff([])); }, [businessId]);
  if (!staff.length || session.coach_user_id === undefined) return null;
  return (
    <div className="st-form" style={{ display: 'grid', gap: 6 }}>
      <label>{tx('studio.coach.CoachShell.191')}
        <select value={value} disabled={busy} onChange={async (e) => {
          const next = e.target.value;
          setBusy(true);
          setError('');
          setDone('');
          try {
            if (session.series_id && all) {
              try {
                const n = await assignCoachSeries(session.id, next || null);
                setDone(tx('studio.coach.CoachShell.192', { v0: n }));
              } catch (x) {
                // before the series SQL runs: this session only
                if (!/studio_assign_coach_series|PGRST202|Could not find the function/.test(String((x as { message?: string })?.message ?? x))) throw x;
                await assignCoach(session.id, next || null);
                setDone(tx('studio.coach.CoachShell.193'));
              }
            } else await assignCoach(session.id, next || null);
            setValue(next);
            onChanged();
          } catch (x) { setError(friendly(x)); } finally { setBusy(false); }
        }}>
          <option value="">{tx('studio.coach.CoachShell.194')}</option>
          {staff.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
        </select>
      </label>
      {session.series_id && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={{ width: 'auto', minHeight: 0 }} />
          {tx('studio.coach.CoachShell.195')}
        </label>
      )}
      {done && <span className="st-mut" role="status">{done}</span>}
      <ErrorLine text={error} />
    </div>
  );
}

/** Delete a session nobody booked (the server refuses otherwise: then it is cancelled instead). */
function DeleteSession({ session, onDone }: { session: Session; onDone: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {!ask ? (
        <button type="button" className="st-btn plain" style={{ color: '#ff8f9a' }} onClick={() => setAsk(true)}><Icon name="trash" size={16} />{' '}{tx('studio.coach.CoachShell.196')}</button>
      ) : (
        <div className="st-actions">
          <button type="button" className="st-btn" style={{ background: 'var(--st-red)' }} disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try { await deleteSession(session.id); onDone(); } catch (e) { setError(friendly(e)); setBusy(false); }
          }}>{busy ? tx('studio.coach.CoachShell.197') : tx('studio.coach.CoachShell.198')}</button>
          <button type="button" className="st-btn plain" onClick={() => setAsk(false)}>{tx('studio.coach.CoachShell.51')}</button>
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  );
}

/** A fixed weekly session: add weeks, or stop it from now on. */
function SeriesActions({ series, onChanged }: { series: string; onChanged: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const run = async (f: () => Promise<number>, done: (n: number) => string) => {
    setBusy(true);
    setError('');
    try { setMsg(done(await f())); onChanged(); } catch (e) { setError(friendly(e)); } finally { setBusy(false); setAsk(false); }
  };
  return (
    <div style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
      <b style={{ fontSize: 14 }}>{tx('studio.coach.CoachShell.199')}</b>
      <div className="st-actions" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="st-btn line" disabled={busy} onClick={() => run(() => extendSeries(series, 4), () => tx('studio.coach.CoachShell.200'))}>{tx('studio.coach.CoachShell.201')}</button>
        {ask ? (
          <button type="button" className="st-btn plain" style={{ color: '#ff8f9a' }} disabled={busy} onClick={() => run(() => endSeries(series, ''), (n) => tx('studio.coach.CoachShell.202', { v0: n }))}>{tx('studio.coach.CoachShell.203')}</button>
        ) : (
          <button type="button" className="st-btn plain" onClick={() => setAsk(true)}>{tx('studio.coach.CoachShell.204')}</button>
        )}
      </div>
      {msg && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </div>
  );
}

/** '' → null (no price); a bad number → undefined. */
function parsePrice(v: string): number | null | undefined {
  if (v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? Math.round(n * 100) / 100 : undefined;
}
const minuteChoices = (cur: number) => [...new Set([30, 45, 60, 75, 90, 120, cur])].sort((a, b) => a - b);

/** The coach's note to participants. Saving a new note tells the booked families. */
export function SessionNote({ session, onSaved }: { session: Session; onSaved: () => void }) {
  const [text, setText] = useState(session.note ?? '');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  if (!open) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {session.note ? <span className="grow"><b>{tx('studio.coach.CoachShell.205')}</b> {session.note}</span> : <span className="grow st-mut">{tx('studio.coach.CoachShell.206')}</span>}
        {msg && <span className="st-tag sky">{msg}</span>}
        <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => { setOpen(true); setMsg(''); }}>
          <Icon name="edit" size={15} /> {session.note ? tx('studio.coach.CoachShell.207') : tx('studio.coach.CoachShell.208')}
        </button>
      </div>
    );
  }
  return (
    <div className="st-form">
      <label>{tx('studio.coach.CoachShell.209')}<input autoFocus maxLength={300} placeholder={tx('studio.coach.CoachShell.166')} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <small className="st-mut">{tx('studio.coach.CoachShell.210')}</small>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={busy} onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const n = await setSessionNote(session.id, text);
            setOpen(false);
            setMsg(text.trim() ? (n ? tx('studio.coach.CoachShell.211', { v0: n }) : tx('studio.coach.CoachShell.212')) : tx('studio.coach.CoachShell.213'));
            onSaved();
          } catch (e) {
            setError(friendly(e));
          } finally {
            setBusy(false);
          }
        }}>{busy ? tx('studio.coach.CoachShell.71') : tx('studio.coach.CoachShell.214')}</button>
        <button type="button" className="st-btn plain" onClick={() => { setOpen(false); setText(session.note ?? ''); }}>{tx('studio.coach.CoachShell.172')}</button>
      </div>
    </div>
  );
}

function EditSession({ session, booked, onClose, onSaved }: { session: Session; booked: number; onClose: () => void; onSaved: () => void }) {
  const start = new Date(session.starts_at);
  const pad = (n: number) => String(n).padStart(2, '0');
  const [f, setF] = useState({
    title: session.title, venue: splitVenue(session.venue).text, venueLink: splitVenue(session.venue).link, capacity: session.capacity,
    date: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    time: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    minutes: Math.round((new Date(session.ends_at).getTime() - start.getTime()) / 60000),
    price: session.price != null ? String(session.price) : '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  return (
    <form className="st-form" style={{ background: 'var(--st-bg)', borderRadius: 16, padding: 12, margin: '4px 0 10px' }} onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      const s = new Date(`${f.date}T${f.time}`);
      const price = parsePrice(f.price);
      if (!f.title.trim() || !joinVenue(f.venue, f.venueLink) || !Number.isFinite(s.getTime())) return setError(tx('studio.coach.CoachShell.145'));
      const badLink = linkError(f.venueLink, f.venue);
      if (badLink) return setError(badLink);
      if (f.capacity < Math.max(1, booked) || f.capacity > 200) return setError(tx('studio.coach.CoachShell.215', { v0: Math.max(1, booked) }));
      if (price === undefined) return setError(tx('studio.coach.CoachShell.146'));
      setBusy(true);
      try {
        await updateSession(session.id, {
          title: f.title.trim(), venue: joinVenue(f.venue, f.venueLink), capacity: f.capacity, price,
          starts_at: s.toISOString(), ends_at: new Date(s.getTime() + f.minutes * 60000).toISOString(),
        });
        onSaved();
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <b>{tx('studio.coach.CoachShell.216')}</b>
      <label>{tx('studio.coach.CoachShell.154')}<input maxLength={120} value={f.title} onChange={set('title')} /></label>
      <div className="st-grid2">
        <label>{tx('studio.coach.CoachShell.156')}<input type="date" value={f.date} onChange={set('date')} /></label>
        <label>{tx('studio.coach.CoachShell.57')}<input type="time" value={f.time} onChange={set('time')} /></label>
      </div>
      <VenueFields text={f.venue} link={f.venueLink}
        onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
      <div className="st-grid2">
        <label>{tx('studio.coach.CoachShell.59')}<input type="number" inputMode="numeric" min={Math.max(1, booked)} max={200} value={f.capacity} onChange={set('capacity')} /></label>
        <label>{tx('studio.coach.CoachShell.60')}<select value={f.minutes} onChange={set('minutes')}>{minuteChoices(f.minutes).map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.CoachShell.61')}</option>)}</select></label>
      </div>
      <label>{tx('studio.coach.CoachShell.160')}<input inputMode="decimal" value={f.price} onChange={set('price')} /></label>
      {booked > 0 && <small className="st-mut">{tx('studio.coach.CoachShell.217')}{' '}{booked}{' '}{tx('studio.coach.CoachShell.218')}</small>}
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.CoachShell.71') : tx('studio.coach.CoachShell.219')}</button>
        <button type="button" className="st-btn plain" onClick={onClose}>{tx('studio.coach.CoachShell.172')}</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ players */
export function InviteCard() {
  return (
    <section className="st-hero st-stripes" style={{ display: 'grid', gap: 10 }}>
      <b style={{ fontSize: 18 }}>{tx('studio.coach.CoachShell.220')}</b>
      <span className="st-mut">{tx('studio.coach.CoachShell.221')}</span>
      <a className="st-btn light" href="#studio/coach/share">{tx('studio.coach.CoachShell.222')}</a>
    </section>
  );
}

export function RunLoader({ business, sessionId }: { business: Business; sessionId: string }) {
  const [s, setS] = useState<Session | null | undefined>(undefined);
  useEffect(() => { sessionToRun(sessionId).then(setS).catch(() => setS(null)); }, [sessionId]);
  if (s === undefined) return <Flow heading={tx('a11y.runHeading')}><Loading /></Flow>;
  return <CoachRun business={business} sessionId={sessionId} session={s} />;
}
