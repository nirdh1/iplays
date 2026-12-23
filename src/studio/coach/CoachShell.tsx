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

/** The coach's menu: six areas, settings and sign-out apart at the bottom. Older addresses still open
 * (today -> calendar day view, players -> trainees, plans/library -> training center, money -> payments). */
const nav: NavItem[] = [
  { id: 'dash', label: 'ראשי', icon: 'dashboard' },
  { id: 'calendar', label: 'יומן', icon: 'calendar' },
  { id: 'trainees', label: 'מתאמנים', icon: 'team' },
  { id: 'training', label: 'מרכז האימונים', short: 'אימונים', icon: 'clipboard' },
  { id: 'payments', label: 'תשלומים', icon: 'wallet' },
  { id: 'messages', label: 'הודעות', icon: 'message' },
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
    myBusinesses(userId).then(setBiz).catch(() => setError('לא ניתן לטעון את העסק'));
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
          <b style={{ fontSize: 20 }}>העסק "{business.name}" סגור</b>
          <span className="st-mut">צוות iPlays סגר את העסק. כל הנתונים נשמרו: המתאמנים, האימונים וההיסטוריה. כדי לפתוח אותו מחדש פנו אלינו דרך "צור קשר" בתפריט.</span>
          <div className="st-actions">
            <a className="st-btn" href="#studio/feedback">צור קשר</a>
            <button type="button" className="st-btn plain" onClick={() => setMenu(true)}>תפריט</button>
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
  const greet = hour < 12 ? 'בוקר טוב' : hour < 18 ? 'צהריים טובים' : 'ערב טוב';
  const today = new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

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
        <b>{plan.days_left <= 1 ? 'תקופת ההתנסות מסתיימת היום' : `נשארו ${plan.days_left} ימים לתקופת ההתנסות`}</b>
        <span className="st-mut"> · פרטים בהגדרות</span>
      </a>
    : null;

  return (
    <Shell
      title={active === 'dash' ? `${greet}${first ? `, ${first}` : ''}` : active === 'settings' ? 'הגדרות' : active === 'staff' ? 'צוות מאמנים' : nav.find((n) => n.id === active)!.label}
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
const weekdays = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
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
  const [name, setName] = useState(profile?.full_name ? `${profile.full_name} · אימונים אישיים` : '');
  const [f, setF] = useState({ title: 'אימון קבוצה קטנה', day: 1, time: '17:00', venue: '', venueLink: '', capacity: 8, minutes: 60, weeks: 8 });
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
  const trialText = couponDays && couponDays >= 60 ? 'חודשיים' : couponDays ? `${couponDays} ימים` : 'חודש';

  const finish = async (withSession: boolean) => {
    if (busy) return;
    if (withSession && (!f.title.trim() || !joinVenue(f.venue, f.venueLink))) {
      setError('צריך שם לאימון ומקום');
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
      setError('השמירה נכשלה. נסו שוב.');
      setBusy(false);
    }
  };

  if (step === 1)
    return (
      // never a dead end: back to the role choice (not #studio, which would land here again) and the menu
      <Flow back="#studio/start" label="שלב 1 מתוך 2" right={<button type="button" className="st-btn plain" onClick={onMenu}>תפריט</button>}>
        <div className="st-steps"><i style={{ width: '50%' }} /></div>
        {isClubOnly(profile?.account_types) && (
          <div className="st-card" role="note" style={{ display: 'grid', gap: 8 }}>
            <b>נרשמת כמועדון או אקדמיה</b>
            <span className="st-mut">כאן פותחים עסק של מאמן. מועדון או אקדמיה נרשמים בהרשמת המועדונים.</span>
            <a className="st-btn" href="#club">להרשמת המועדון</a>
          </div>
        )}
        <h1>בוא נקים את העסק שלך</h1>
        <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>שני שלבים קצרים, ויש לך קישור הרשמה לשלוח להורים.</p>
        <div className="st-form">
          <span style={{ fontWeight: 700 }}>איזה ענף?</span>
          <SportCards value={sport} onChange={setSport} />
          <label>שם העסק<input maxLength={120} placeholder="למשל: דני כהן · אימוני כדורגל" value={name} onChange={(e) => setName(e.target.value)} /></label>
          {!LAUNCH_FREE && <label>קוד קופון (לא חובה)<input value={coupon} onChange={(e) => { setCoupon(e.target.value); setCouponError(''); }} dir="ltr" autoCapitalize="none" autoComplete="off" maxLength={32} placeholder="אם קיבלתם קוד" /></label>}
        </div>
        <p className="st-mut" style={{ margin: 0 }}>{LAUNCH_FREE ? 'חינם, בלי הגבלה ובלי כרטיס אשראי.' : 'חודש התנסות חינם, בלי כרטיס אשראי. עם קוד קופון: חודשיים.'}</p>
        <ErrorLine text={couponError} />
        <span className="fill" />
        <button type="button" className="st-btn big" disabled={!name.trim() || !sport || busy} onClick={() => void next()}>{busy ? 'בודק…' : 'המשך'}</button>
      </Flow>
    );

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  return (
    <Flow back="#studio/coach" label="שלב 2 מתוך 2" right={<button type="button" className="st-btn plain" onClick={() => setStep(1)}>חזרה</button>}>
      <div className="st-steps"><i style={{ width: '100%' }} /></div>
      <h1>האימון הקבוע הראשון</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>ההורים יירשמו אליו מהקישור. אפשר לשנות הכול אחר כך.</p>
      <div className="st-sheet">
        <label className="r"><span>שם</span><input maxLength={120} value={f.title} onChange={set('title')} /></label>
        <label className="r"><span>יום</span>
          <select value={f.day} onChange={set('day')}>{weekdays.map((d, i) => <option key={d} value={i}>כל יום {d}</option>)}</select>
        </label>
        <label className="r"><span>שעה</span><input type="time" value={f.time} onChange={set('time')} /></label>
        <VenueFields row text={f.venue} link={f.venueLink} placeholder="מגרש, אולם, פארק"
          onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
        <label className="r"><span>מקומות</span><input type="number" inputMode="numeric" min={1} max={200} value={f.capacity} onChange={set('capacity')} /></label>
        <label className="r"><span>משך</span>
          <select value={f.minutes} onChange={set('minutes')}>{[45, 60, 75, 90].map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select>
        </label>
        <label className="r"><span>לכמה שבועות</span>
          <select value={f.weeks} onChange={set('weeks')}>{[4, 8, 12].map((n) => <option key={n} value={n}>{n} שבועות</option>)}</select>
        </label>
      </div>
      <p className="st-mut" style={{ margin: 0 }}>{LAUNCH_FREE ? 'חינם, בלי הגבלה ובלי כרטיס אשראי.' : `${trialText} התנסות חינם${couponDays ? ' עם הקופון' : ''}. בלי כרטיס אשראי ובלי חיוב אוטומטי.`}</p>
      <ErrorLine text={error} />
      <span className="fill" />
      <button type="button" className="st-btn big" disabled={busy} onClick={() => void finish(true)}>{busy ? 'יוצר…' : 'צור קישור הרשמה'}</button>
      <button type="button" className="st-btn plain" disabled={busy} onClick={() => void finish(false)}>דלג, אצור אימונים אחר כך</button>
    </Flow>
  );
}

function SportPrompt({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [sport, setSport] = useState<CoachSport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Flow label="עדכון קצר">
      <h1>באיזה ענף אתה מאמן?</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>
        iPlays מתמקדת עכשיו בכדורגל ובכדורסל: ספריית התרגילים, המערכים והמדדים מותאמים לענף שתבחר. כל המידע של העסק נשאר כמו שהוא.
      </p>
      <SportCards value={sport} onChange={setSport} />
      <ErrorLine text={error} />
      <span className="fill" />
      <button type="button" className="st-btn big" disabled={!sport || busy} onClick={async () => {
        if (!sport) return;
        setBusy(true);
        setError('');
        try { onSaved(await updateBusiness(business.id, { sport })); } catch (x) { setError(friendly(x)); setBusy(false); }
      }}>{busy ? 'שומר…' : 'שמירה והמשך'}</button>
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
      .catch(() => setError('יצירת הקישור נכשלה'));
    sessionsBetween(business.id, new Date(), addDays(new Date(), 30)).then((s) => setNext(s.find((x) => x.status === 'scheduled') ?? null)).catch(() => undefined);
  }, [business.id]);
  const text = `${business.name}: הרשמה לאימונים ב-iPlays. בוחרים אימון ונרשמים בלחיצה: ${link}`;
  return (
    <Flow back="#studio/coach" label="הקישור שלך">
      <span style={{ width: 56, height: 56, borderRadius: 18, background: 'var(--st-vio-soft)', color: 'var(--st-vio)', display: 'grid', placeItems: 'center' }}><Icon name="check" size={28} /></span>
      <h1>הקישור שלך מוכן</h1>
      <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>שלח אותו לקבוצת הוואטסאפ של ההורים. כל הורה נרשם לבד, ואתה רואה מי מגיע. הקישור בתוקף 7 ימים.</p>
      <small className="st-mut" style={{ fontWeight: 700 }}>ככה ההורים יראו את זה</small>
      <div className="st-card" style={{ display: 'grid', gap: 12, border: '1px solid var(--st-line)' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="st-jersey lg" style={{ borderRadius: 14 }}>{initials(business.name)}</span>
          <div style={{ display: 'grid' }}><b style={{ fontSize: 17 }}>{business.name}</b><span className="st-mut">{sportLabelOf(business.sport)}</span></div>
        </div>
        {next && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--st-bg)', borderRadius: 14, padding: '12px 14px', gap: 10 }}>
            <div style={{ display: 'grid' }}><b>{fmtDay(next.starts_at)} · {fmtTime(next.starts_at)}</b><span className="st-mut">{next.title} · {next.capacity} מקומות</span></div>
            <span className="st-tag" style={{ background: 'var(--st-vio-fill)', color: '#fff', padding: '8px 14px' }}>הרשמה</span>
          </div>
        )}
      </div>
      <ErrorLine text={error} />
      <span className="fill" />
      <a className="st-btn big" aria-disabled={!link} href={link ? `https://wa.me/?text=${encodeURIComponent(text)}` : undefined} target="_blank" rel="noreferrer">
        <Icon name="whatsapp" size={22} /> שלח בוואטסאפ
      </a>
      <button type="button" className="st-btn line" disabled={!link} onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}>
        {copied ? 'הקישור הועתק' : 'העתק קישור'}
      </button>
      <a className="st-btn plain" href="#studio/coach">לדף הבית</a>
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
    })().catch(() => live && setError('טעינת הנתונים נכשלה'));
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
const calViews: [CalView, string][] = [['day', 'יום'], ['week', 'שבוע'], ['month', 'חודש'], ['list', 'רשימה']];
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
      <div className="st-seg" role="tablist" aria-label="תצוגה">
        {calViews.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      <button type="button" className="st-btn line" onClick={goToday}>היום</button>
    </div>
  );
  const newBtn = !adding && !copyOf && <button type="button" className="st-btn big" onClick={() => setAdding(true)}><Icon name="plus" size={20} /> אימון חדש</button>;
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
          <TimeGrid start={start} onStart={(d) => { setStart(d); setOpen(null); }} onPick={setOpen} onSlot={setSlot} emptyText="אין אימונים בשבוע הזה"
            items={[
              ...week.sessions.map((s) => ({
                id: s.id, at: s.starts_at, end: s.ends_at, title: s.title, kind: 'solo' as const, fixed: !!s.series_id, cancelled: s.status === 'cancelled',
                sub: [`${wb(s.id)}/${s.capacity}`, venueText(s.venue), coachName(s.coach_user_id)].filter(Boolean).join(' · '),
              })),
              ...week.games.map((g) => ({
                id: 'g' + g.id + g.player_id, at: g.starts_at, title: `משחק · ${g.first_name}`, kind: 'game' as const, cancelled: g.canceled,
                sub: `מול ${g.opponent} · ${g.team_name}${g.time_known ? '' : ' · שעה לא ידועה'}`,
              })),
              ...week.club.map((c) => ({
                id: 'c' + c.id, at: c.starts_at, end: c.ends_at, title: `${c.business_name} · ${c.title}`, kind: 'own' as const,
                cancelled: c.status === 'cancelled', sub: venueText(c.venue),
              })),
            ]} />
        )}
        {slot && (
          <Sheet title="אימון חדש" onClose={() => setSlot(null)}>
            <NewSession bare at={slot} business={business} groups={grp} onClose={() => setSlot(null)} onCreated={reloadAll} />
          </Sheet>
        )}
        {clubSession && (
          <Sheet title={`${fmtDay(clubSession.starts_at)} · ${fmtTime(clubSession.starts_at)} · ${clubSession.title}`} onClose={() => setOpen(null)}>
            <span className="st-kind own" style={{ justifySelf: 'start' }}><Icon name="shield" size={13} /> במועדון: {clubSession.business_name}</span>
            <span className="st-mut">{venueText(clubSession.venue)} · {clubSession.booked}/{clubSession.capacity} נרשמו</span>
            <WazeButton venue={clubSession.venue} />
            {clubSession.status === 'cancelled' && <span className="st-tag red" style={{ justifySelf: 'start' }}>בוטל</span>}
            <a className="st-btn" style={{ justifySelf: 'start' }} href={`#studio/club/${clubSession.business_id}/calendar`}>פתיחה במועדון</a>
          </Sheet>
        )}
        {game && (
          <Sheet title={`משחק של ${game.first_name} ${game.last_name}`} onClose={() => setOpen(null)}>
            <b>{fmtDay(game.starts_at)} · {game.time_known ? fmtTime(game.starts_at) : 'שעה טרם נקבעה'}</b>
            <span className="st-mut">{game.team_name} {game.home ? 'בבית' : 'בחוץ'} מול {game.opponent}{game.venue ? ` · ${venueText(game.venue)}` : ''}</span>
            <WazeButton venue={game.venue} />
            <small className="st-mut">המשפחה שיתפה את לוח המשחקים. כדאי לא לקבוע אימון קשה יום לפני משחק.</small>
          </Sheet>
        )}
        {picked && (
          <Sheet title={<>{fmtDay(picked.starts_at)} · {fmtTime(picked.starts_at)} · {picked.title}{picked.series_id && <span className="st-tag gold" style={{ marginInlineStart: 6 }}>קבוע</span>}</>} onClose={() => setOpen(null)}>
            {picked.status === 'scheduled' ? <SessionPanel key={picked.id} businessId={business.id} session={picked} onChanged={reloadAll} onCopy={onCopy} /> : (
              <>
                <span className="st-tag red" style={{ justifySelf: 'start' }}>בוטל</span>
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
        {byDay.size === 0 && <Empty>אין אימונים בשבועות הקרובים</Empty>}
        {[...byDay.entries()].map(([k, list]) => (
          <section key={k} className="st-card">
            <h2>{sameDay(new Date(list[0].starts_at), new Date()) ? 'היום' : fmtDay(list[0].starts_at)}</h2>
            {list.map((s) => {
              const n = booked(s.id);
              return (
                <div key={s.id}>
                  <button type="button" className="st-row" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'right' }}
                    onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                    <b className="st-num" style={{ fontSize: 20 }}>{fmtTime(s.starts_at)}</b>
                    <span className="grow" style={{ display: 'grid' }}>
                      <span style={{ fontWeight: 600 }}>{s.title}{s.series_id && <span className="st-tag gold" style={{ marginInlineStart: 6 }}>קבוע</span>}</span>
                      <span className="st-mut">{venueText(s.venue)}</span>
                    </span>
                    {s.status === 'cancelled' ? <span className="st-tag red">בוטל</span> : <span className={n >= s.capacity ? 'st-tag gold' : 'st-tag'}>{n}/{s.capacity}</span>}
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
  const label = day.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={`אימוני ${label}`}>
      <div className="st-daybar">
        <button type="button" className="st-bell" aria-label="היום הקודם" onClick={() => onDay(addDays(day, -1))}><Icon name="chevron" size={20} className="st-flip" /></button>
        <b>{isToday ? `היום · ${label}` : label}</b>
        <button type="button" className="st-bell" aria-label="היום הבא" onClick={() => onDay(addDays(day, 1))}><Icon name="chevron" size={20} /></button>
      </div>
      {!d ? <Loading /> : d.sessions.length === 0 ? <Empty>אין אימונים ביום הזה</Empty> : d.sessions.map((x) => {
        const n = d.bookings.filter((b) => b.session_id === x.id && b.status === 'booked').length;
        const mins = Math.round((new Date(x.ends_at).getTime() - new Date(x.starts_at).getTime()) / 60000);
        const past = new Date(x.ends_at) < new Date();
        const plan = d.plans.get(x.id);
        const coach = coachName(x.coach_user_id);
        return (
          <div key={x.id} className="st-session">
            <button type="button" className="st-session-head" aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
              <span className="t"><b className="st-num">{fmtTime(x.starts_at)}</b><small>{mins} דק׳</small></span>
              <span className="grow">
                <b>{x.title}</b>
                <span className="st-mut"><Icon name="pin" size={13} /> {venueText(x.venue)}{coach ? ` · ${coach}` : ''}</span>
                <span className="tags">
                  <span className="st-tag muted">{x.capacity === 1 ? 'אישי' : 'קבוצתי'}</span>
                  {x.series_id && <span className="st-tag gold">קבוע</span>}
                  {plan ? <span className="st-tag sky"><Icon name="clipboard" size={12} /> {plan}</span> : <span className="st-tag muted">אין מערך</span>}
                </span>
              </span>
              <span className="side">
                {x.status === 'cancelled' ? <span className="st-tag red">בוטל</span> : past ? <span className="st-tag muted">התקיים</span> : <span className="st-tag sky">מתוכנן</span>}
                {x.status !== 'cancelled' && <span className="st-k">{n}/{x.capacity} נרשמו · {Math.max(0, x.capacity - n)} פנויים</span>}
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
  const title = first.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={`חודש ${title}`}>
      <div className="st-daybar">
        <button type="button" className="st-bell" aria-label="החודש הקודם" onClick={() => onMonth(new Date(first.getFullYear(), first.getMonth() - 1, 1))}><Icon name="chevron" size={20} className="st-flip" /></button>
        <b>{title}</b>
        <button type="button" className="st-bell" aria-label="החודש הבא" onClick={() => onMonth(new Date(first.getFullYear(), first.getMonth() + 1, 1))}><Icon name="chevron" size={20} /></button>
      </div>
      {!list ? <Loading /> : (
        <div className="st-month" role="grid">
          {['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'].map((w) => <span key={w} className="wd" role="columnheader">{w}</span>)}
          {cells.map((c) => {
            const items = list.filter((x) => sameDay(new Date(x.starts_at), c));
            const on = items.filter((x) => x.status === 'scheduled');
            const out = c.getMonth() !== first.getMonth();
            const today = sameDay(c, new Date());
            return (
              <button key={c.toISOString()} type="button" role="gridcell" className={['d', out ? 'out' : '', today ? 'today' : '', on.length ? 'has' : ''].join(' ')}
                aria-label={`${c.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}: ${on.length} אימונים`} onClick={() => onDay(c)}>
                <span className="n">{c.getDate()}</span>
                {on.slice(0, 2).map((x) => <span key={x.id} className="ev">{fmtTime(x.starts_at)} {x.title}</span>)}
                {on.length > 2 && <span className="more">+{on.length - 2}</span>}
                {items.length > on.length && <span className="cx">{items.length - on.length} בוטלו</span>}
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
    attendance(session.id).then(setRows).catch(() => setError('טעינת הנרשמים נכשלה'));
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
      {session.price != null && <span className="st-mut">מחיר: ₪{Number(session.price).toLocaleString('he-IL')}</span>}
      {session.note !== undefined && session.status === 'scheduled' && <SessionNote session={session} onSaved={onChanged} />}
      <SessionCoach businessId={businessId} session={session} onChanged={onChanged} />
      <SessionPlan businessId={businessId} s={session} />
      {!rows ? <Loading /> : <span className="st-mut">{rows.length ? rows.map((r) => r.player_name.split(' ')[0]).join(', ') : 'אין נרשמים עדיין'}</span>}
      {rows && !started && <SessionBook businessId={businessId} session={session} booked={rows}
        onChanged={() => { attendance(session.id).then(setRows).catch(() => undefined); sessionExtras(session.id).then(setExtras).catch(() => undefined); onChanged(); }} />}
      {extras && extras.waitlist.length > 0 && (
        <span className="st-mut">רשימת המתנה: {extras.waitlist.map((w, i) => `${i + 1}. ${w.first_name}`).join(' · ')}</span>
      )}
      {extras && extras.late.map((l) => (
        <div key={l.player_id} className="st-row" style={{ alignItems: 'center' }}>
          <span className="grow"><b>{l.first_name}</b> <span className="st-mut">ביטל באיחור · יחויב</span></span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={async () => {
            try { await waiveLateCancel(session.id, l.player_id); setExtras((o) => o && { ...o, late: o.late.filter((x) => x.player_id !== l.player_id) }); } catch (e) { setError(friendly(e)); }
          }}>ויתור על החיוב</button>
        </div>
      ))}
      {rides.length > 0 && (
        <span className="st-mut" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <Icon name="car" size={15} /> טרמפים: {rides.map((n) => `${n.first_name} (${rideDirLabel[n.direction]}, ${n.area}${n.taken ? ', מסודר' : ''})`).join(' · ')}
        </span>
      )}
      <div className="st-actions">
        <a className="st-btn" href={`#studio/coach/live/${session.id}`}>נוכחות</a>
        {started && <a className="st-btn ghost" href={`#studio/coach/report/${session.id}`}>דוח אימון</a>}
        <button type="button" className="st-btn line" onClick={() => setEditing(true)}><Icon name="edit" size={16} /> עריכה</button>
        {onCopy && <button type="button" className="st-btn line" onClick={() => onCopy(session)}><Icon name="copy" size={16} /> שכפול</button>}
      </div>
      {!started && rows && <SessionRemind businessId={businessId} session={session} booked={rows.length} />}
      <SessionAlbums sessionId={session.id} />
      {session.series_id && <SeriesActions series={session.series_id} onChanged={onChanged} />}
      {rows && rows.length === 0 && !extras?.waitlist.length && <DeleteSession session={session} onDone={onChanged} />}
      {!started && (!cancelOpen ? (
        <button type="button" className="st-btn plain" onClick={() => setCancelOpen(true)}>{session.series_id ? 'ביטול האימון הזה בלבד' : 'ביטול האימון'}</button>
      ) : (
        <div className="st-form">
          <label>סיבה (תישלח לנרשמים)<input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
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
            }}>אישור ביטול</button>
            <button type="button" className="st-btn plain" onClick={() => setCancelOpen(false)}>חזרה</button>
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
          setError('יש למלא שם, מקום, תאריך ושעה');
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
          setError('מחיר לא תקין');
          return;
        }
        if (fixed.length > f.capacity) {
          setError('יש יותר מתאמנים קבועים ממקומות');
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
          setError(friendly(x) === 'משהו השתבש. נסו שוב.' ? 'יצירת האימון נכשלה' : friendly(x));
          setBusy(false);
        }
      }}>
        {copy && <span className="st-tag sky" style={{ justifySelf: 'start' }}>שכפול של "{copy.title}". בדקו תאריך ושעה</span>}
        <div className="st-seg" role="radiogroup" aria-label="סוג האימון">
          <button type="button" role="radio" aria-checked={f.capacity === 1} className={f.capacity === 1 ? 'on' : ''} onClick={() => setF((o) => ({ ...o, capacity: 1 }))}>אימון אישי</button>
          <button type="button" role="radio" aria-checked={f.capacity > 1} className={f.capacity > 1 ? 'on' : ''} onClick={() => setF((o) => ({ ...o, capacity: o.capacity > 1 ? o.capacity : 8 }))}>אימון קבוצתי</button>
        </div>
        <label>שם האימון<input autoFocus maxLength={120} placeholder={f.capacity === 1 ? 'אימון אישי' : 'קבוצת חלוצים'} value={f.title} onChange={set('title')} /></label>
        <div className="st-grid2">
          <label>תאריך<input type="date" value={f.date} onChange={set('date')} /></label>
          <label>שעה<input type="time" value={f.time} onChange={set('time')} /></label>
        </div>
        <VenueFields text={f.venue} link={f.venueLink} placeholder="מגרש הדר יוסף"
          onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
        <div className="st-grid2">
          <label>מקומות (הגבלת משתתפים)<input type="number" inputMode="numeric" min={1} max={200} value={f.capacity} onChange={set('capacity')} /></label>
          <label>משך<select value={f.minutes} onChange={set('minutes')}>{minuteChoices(f.minutes).map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select></label>
        </div>
        <small className="st-mut">ההרשמה פתוחה לפי סדר הגעה עד שהמקומות נגמרים; מי שנרשם אחר כך נכנס לרשימת המתנה ועולה אוטומטית כשמתפנה מקום.</small>
        <div className="st-grid2">
          <label>מחיר לשחקן (₪, לא חובה)<input inputMode="decimal" placeholder="150" value={f.price} onChange={set('price')} /></label>
          <label>חוזר<select value={f.weeks} onChange={set('weeks')}>{[1, 4, 8, 12, 26].map((n) => <option key={n} value={n}>{n === 1 ? 'פעם אחת' : n === 26 ? 'אימון קבוע · חצי שנה' : `אימון קבוע · ${n} שבועות`}</option>)}</select></label>
        </div>
        {f.weeks === 1 && (
          <label>הערה למשתתפים (לא חובה)<input maxLength={300} placeholder="להגיע עם נעלי ספורט ובקבוק מים" value={f.note} onChange={set('note')} /></label>
        )}
        {f.weeks > 1 && players.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 14 }}>מתאמנים קבועים (לא חובה)</b>
            <span className="st-mut">אפשר לדלג. מי שתבחרו נרשם מראש לכל המפגשים. כל השאר מקבלים הודעה שהאימון פתוח ונרשמים בעצמם לכל מפגש.</span>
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
            <label>למי<select value={f.group} onChange={set('group')}><option value="">כל השחקנים</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          )}
        </div>
        <div className="st-actions">
          <button className="st-btn" disabled={busy}>{busy ? 'יוצר…' : 'יצירה'}</button>
          <button type="button" className="st-btn plain" onClick={onClose}>ביטול</button>
        </div>
        <ErrorLine text={error} />
      </form>
  );
  return bare ? form : <section className="st-card"><h2>{copy ? 'שכפול אימון' : 'אימון חדש'}</h2>{form}</section>;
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
      setDone(on ? `${name} נרשם/ה. נשלחה הודעה למשפחה` : `הרישום של ${name} בוטל. נשלחה הודעה למשפחה`);
      setPick('');
      onChanged();
    } catch (x) {
      const m = String((x as { message?: string })?.message ?? x);
      setError(/studio_coach_book|PGRST202|Could not find the function/.test(m) ? 'צריך להריץ קודם את עדכון השרת (iplays-studio-coach-bookings.sql)' : friendly(x));
    } finally { setBusy(false); }
  };
  if (!open) {
    return (
      <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} /> רישום שחקן לאימון
      </button>
    );
  }
  const ids = new Set(booked.map((b) => b.player_id));
  const free = (players ?? []).filter((p) => !ids.has(p.player_id));
  const full = booked.length >= session.capacity;
  return (
    <div className="st-form" style={{ display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 14 }}>רישום שחקן לאימון</b>
      {!players ? <Loading /> : full ? <span className="st-mut">האימון מלא ({booked.length}/{session.capacity}). אפשר להוריד מישהו או להגדיל את מספר המקומות בעריכה.</span> : free.length === 0 ? (
        <span className="st-mut">כל השחקנים שלך כבר רשומים.</span>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
          <label className="grow" style={{ minWidth: 160 }}>שחקן
            <select value={pick} disabled={busy} onChange={(e) => setPick(e.target.value)}>
              <option value="">בחירה…</option>
              {free.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
            </select>
          </label>
          <button type="button" className="st-btn" disabled={busy || !pick} onClick={() => {
            const p = free.find((x) => x.player_id === pick);
            if (p) void run(p.player_id, true, p.first_name);
          }}>{busy ? 'רושם…' : 'רישום'}</button>
        </div>
      )}
      {booked.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {booked.map((b) => {
            const first = b.player_name.split(' ')[0];
            return (
              <button key={b.player_id} type="button" className="st-toggle on" disabled={busy} aria-label={`הסרת ${first} מהאימון`}
                onClick={() => setDrop({ id: b.player_id, name: first })}>{first} ✕</button>
            );
          })}
        </div>
      )}
      {drop && (
        <div className="st-row" style={{ alignItems: 'center', gap: 8 }}>
          <span className="grow">להוריד את {drop.name} מהאימון?</span>
          <button type="button" className="st-btn" disabled={busy} onClick={() => void run(drop.id, false, drop.name)}>הורדה</button>
          <button type="button" className="st-btn plain" disabled={busy} onClick={() => setDrop(null)}>לא</button>
        </div>
      )}
      {done && <span className="st-mut" role="status">{done}</span>}
      <ErrorLine text={error} />
      <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }} onClick={() => { setOpen(false); setDone(''); setError(''); }}>סגירה</button>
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
      <label>מי מאמן
        <select value={value} disabled={busy} onChange={async (e) => {
          const next = e.target.value;
          setBusy(true);
          setError('');
          setDone('');
          try {
            if (session.series_id && all) {
              try {
                const n = await assignCoachSeries(session.id, next || null);
                setDone(`עודכנו ${n} מפגשים, וגם מפגשים שיתווספו לסדרה`);
              } catch (x) {
                // before the series SQL runs: this session only
                if (!/studio_assign_coach_series|PGRST202|Could not find the function/.test(String((x as { message?: string })?.message ?? x))) throw x;
                await assignCoach(session.id, next || null);
                setDone('עודכן רק המפגש הזה');
              }
            } else await assignCoach(session.id, next || null);
            setValue(next);
            onChanged();
          } catch (x) { setError(friendly(x)); } finally { setBusy(false); }
        }}>
          <option value="">אני</option>
          {staff.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
        </select>
      </label>
      {session.series_id && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={{ width: 'auto', minHeight: 0 }} />
          לכל המפגשים הבאים באימון הקבוע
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
        <button type="button" className="st-btn plain" style={{ color: '#ff8f9a' }} onClick={() => setAsk(true)}><Icon name="trash" size={16} /> מחיקת האימון</button>
      ) : (
        <div className="st-actions">
          <button type="button" className="st-btn" style={{ background: 'var(--st-red)' }} disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try { await deleteSession(session.id); onDone(); } catch (e) { setError(friendly(e)); setBusy(false); }
          }}>{busy ? 'מוחק…' : 'למחוק לגמרי?'}</button>
          <button type="button" className="st-btn plain" onClick={() => setAsk(false)}>חזרה</button>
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
      <b style={{ fontSize: 14 }}>אימון קבוע</b>
      <div className="st-actions" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="st-btn line" disabled={busy} onClick={() => run(() => extendSeries(series, 4), () => 'נוספו 4 שבועות')}>הוספת 4 שבועות</button>
        {ask ? (
          <button type="button" className="st-btn plain" style={{ color: '#ff8f9a' }} disabled={busy} onClick={() => run(() => endSeries(series, ''), (n) => `האימון הקבוע הסתיים, ${n} מפגשים בוטלו`)}>לסיים את כל המפגשים הבאים?</button>
        ) : (
          <button type="button" className="st-btn plain" onClick={() => setAsk(true)}>סיום האימון הקבוע</button>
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
        {session.note ? <span className="grow"><b>הערה:</b> {session.note}</span> : <span className="grow st-mut">אין הערה למשתתפים</span>}
        {msg && <span className="st-tag sky">{msg}</span>}
        <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => { setOpen(true); setMsg(''); }}>
          <Icon name="edit" size={15} /> {session.note ? 'שינוי הערה' : 'הוספת הערה'}
        </button>
      </div>
    );
  }
  return (
    <div className="st-form">
      <label>הערה למשתתפים<input autoFocus maxLength={300} placeholder="להגיע עם נעלי ספורט ובקבוק מים" value={text} onChange={(e) => setText(e.target.value)} /></label>
      <small className="st-mut">הנרשמים יקבלו התראה עם ההערה.</small>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={busy} onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const n = await setSessionNote(session.id, text);
            setOpen(false);
            setMsg(text.trim() ? (n ? `נשלח ל-${n} משפחות` : 'נשמר') : 'ההערה הוסרה');
            onSaved();
          } catch (e) {
            setError(friendly(e));
          } finally {
            setBusy(false);
          }
        }}>{busy ? 'שומר…' : 'שמירה ושליחה'}</button>
        <button type="button" className="st-btn plain" onClick={() => { setOpen(false); setText(session.note ?? ''); }}>ביטול</button>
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
      if (!f.title.trim() || !joinVenue(f.venue, f.venueLink) || !Number.isFinite(s.getTime())) return setError('יש למלא שם, מקום, תאריך ושעה');
      const badLink = linkError(f.venueLink, f.venue);
      if (badLink) return setError(badLink);
      if (f.capacity < Math.max(1, booked) || f.capacity > 200) return setError(`מספר המקומות צריך להיות לפחות ${Math.max(1, booked)} (כמספר הנרשמים)`);
      if (price === undefined) return setError('מחיר לא תקין');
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
      <b>עריכת האימון</b>
      <label>שם האימון<input maxLength={120} value={f.title} onChange={set('title')} /></label>
      <div className="st-grid2">
        <label>תאריך<input type="date" value={f.date} onChange={set('date')} /></label>
        <label>שעה<input type="time" value={f.time} onChange={set('time')} /></label>
      </div>
      <VenueFields text={f.venue} link={f.venueLink}
        onText={(v) => setF((o) => ({ ...o, venue: v }))} onLink={(v) => setF((o) => ({ ...o, venueLink: v }))} />
      <div className="st-grid2">
        <label>מקומות<input type="number" inputMode="numeric" min={Math.max(1, booked)} max={200} value={f.capacity} onChange={set('capacity')} /></label>
        <label>משך<select value={f.minutes} onChange={set('minutes')}>{minuteChoices(f.minutes).map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select></label>
      </div>
      <label>מחיר לשחקן (₪, לא חובה)<input inputMode="decimal" value={f.price} onChange={set('price')} /></label>
      {booked > 0 && <small className="st-mut">אם משנים שעה או מקום, {booked} הנרשמים יקבלו הודעה.</small>}
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        <button type="button" className="st-btn plain" onClick={onClose}>ביטול</button>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------ players */
export function InviteCard() {
  return (
    <section className="st-hero st-stripes" style={{ display: 'grid', gap: 10 }}>
      <b style={{ fontSize: 18 }}>הזמנת שחקנים</b>
      <span className="st-mut">קישור אחד לקבוצת הוואטסאפ. כל הורה בוחר ילד, נרשם לאימון, ואתה רואה מי מגיע.</span>
      <a className="st-btn light" href="#studio/coach/share">ליצירת קישור</a>
    </section>
  );
}

export function RunLoader({ business, sessionId }: { business: Business; sessionId: string }) {
  const [s, setS] = useState<Session | null | undefined>(undefined);
  useEffect(() => { sessionToRun(sessionId).then(setS).catch(() => setS(null)); }, [sessionId]);
  if (s === undefined) return <Flow heading="ניהול אימון"><Loading /></Flow>;
  return <CoachRun business={business} sessionId={sessionId} session={s} />;
}
