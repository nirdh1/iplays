import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Shell, Loading, ErrorLine, Empty, Soon, Fill, type NavItem } from '../ui';
import { WorkspaceMenu, initials } from '../StudioApp';
import {
  addDays, attendance, bookingsFor, cancelSession, createBusiness, createInvite, createSession, fmtDay, fmtTime,
  friendly, groups as loadGroups, markAttendance, myBusinesses, roster, sameDay, sessionsBetween, startOfWeek,
  type Booking, type Business, type Group, type Session, type Trainee,
} from '../data';
import { TraineeCard } from './TraineeCard';

const nav: NavItem[] = [
  { id: 'today', label: 'היום', icon: 'home' },
  { id: 'calendar', label: 'יומן', icon: 'calendar' },
  { id: 'trainees', label: 'מתאמנים', icon: 'team' },
  { id: 'content', label: 'תוכן', icon: 'grid' },
  { id: 'business', label: 'העסק', icon: 'wallet' },
];

export function CoachShell({ tab, param }: { tab: string; param: string }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const [biz, setBiz] = useState<Business[] | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!userId) return;
    myBusinesses(userId).then(setBiz).catch(() => setError('לא ניתן לטעון את העסק'));
  }, [userId]);
  const active = nav.some((n) => n.id === tab) ? tab : 'today';
  const business = biz?.[0];
  const hello = profile?.full_name?.split(' ')[0];
  const today = new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

  let body;
  if (error) body = <ErrorLine text={error} />;
  else if (!biz) body = <Loading />;
  else if (!business) body = <CreateBusiness onCreated={(b) => setBiz([b])} />;
  else if (active === 'calendar') body = <CoachCalendar business={business} openNew={param === 'new'} />;
  else if (active === 'trainees')
    body = param && param !== 'invite' ? <TraineeCard business={business} playerId={param} /> : <Trainees business={business} openInvite={param === 'invite'} />;
  else if (active === 'content')
    body = (
      <>
        <Soon title="מערכי אימון וספריית תרגילים">ספריית התרגילים, עורך המגרש ובניית מערכים מ-Club OS יעברו לכאן, מותאמים לעסק פרטי.</Soon>
        <Soon title="תוכניות תרגול לבית">תוכנית שבועית מתרגילי הספרייה. בינתיים אפשר להקצות משימת בית מכרטיס המתאמן.</Soon>
      </>
    );
  else if (active === 'business') body = <BusinessTab business={business} />;
  else body = <CoachToday business={business} />;

  return (
    <Shell
      title={active === 'today' ? (hello ? `שלום ${hello}` : 'היום') : nav.find((n) => n.id === active)!.label}
      subtitle={active === 'today' ? today : business?.name}
      avatar={initials(profile?.full_name)}
      onAvatar={() => setMenu(true)}
      nav={nav}
      active={active}
      base="studio/coach"
    >
      {body}
      {menu && <WorkspaceMenu current="coach" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

function CreateBusiness({ onCreated }: { onCreated: (b: Business) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="st-card hero">
      <div className="st-big">ברוכים הבאים ל-iPlays למאמנים</div>
      <p className="st-mut">שלב אחד וזהו: איך קוראים לעסק שלך? (אפשר את השם שלך)</p>
      <form
        className="st-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          setError('');
          try {
            onCreated(await createBusiness(name));
          } catch {
            setError('פתיחת העסק נכשלה. נסו שוב.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <input aria-label="שם העסק" placeholder="למשל: דני כהן · אימוני כדורגל אישיים" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="st-btn" disabled={busy || !name.trim()}>
          {busy ? 'פותח…' : 'פתיחת העסק'}
        </button>
        <ErrorLine text={error} />
      </form>
    </section>
  );
}

/* ------------------------------------------------------------ today */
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

function CoachToday({ business }: { business: Business }) {
  const { data, error } = useWindowData(business.id, -30, 14);
  const view = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const live = data.sessions.filter((s) => s.status === 'scheduled');
    const booked = (id: string) => data.bookings.filter((b) => b.session_id === id && b.status === 'booked');
    const next = live.find((s) => new Date(s.ends_at) > now);
    const todays = live.filter((s) => sameDay(new Date(s.starts_at), now));
    const wk0 = startOfWeek(now), wk1 = addDays(wk0, 7);
    const week = live.filter((s) => new Date(s.starts_at) >= wk0 && new Date(s.starts_at) < wk1);
    const weekBooked = week.reduce((n, s) => n + booked(s.id).length, 0);
    const weekCap = week.reduce((n, s) => n + s.capacity, 0);
    const cancels7 = data.bookings.filter((b) => b.status === 'cancelled' && b.cancelled_at && new Date(b.cancelled_at) > addDays(now, -7)).length;
    const unmarked = live.filter((s) => new Date(s.ends_at) < now && booked(s.id).some((b) => b.attendance === 'pending'));
    const absences = new Map<string, number>();
    data.bookings.filter((b) => b.status === 'booked' && b.attendance === 'absent').forEach((b) => absences.set(b.player_id, (absences.get(b.player_id) ?? 0) + 1));
    const often = data.trainees.filter((t) => (absences.get(t.player_id) ?? 0) >= 2).map((t) => ({ t, n: absences.get(t.player_id)! }));
    return { next, nextBooked: next ? booked(next.id).length : 0, todays, booked, week, weekBooked, weekCap, cancels7, unmarked, often };
  }, [data]);

  if (error) return <ErrorLine text={error} />;
  if (!data || !view) return <Loading />;
  const { next } = view;
  return (
    <div className="st-cols">
      <div style={{ display: 'grid', gap: 12 }}>
        {next ? (
          <section className="st-card hero">
            <small>{new Date(next.starts_at) <= new Date() ? 'עכשיו' : `הבא · ${fmtDay(next.starts_at)}`}</small>
            <div className="st-big">
              {fmtTime(next.starts_at)} · {next.title}
            </div>
            <small>
              {next.venue} · {view.nextBooked}/{next.capacity} נרשמו
            </small>
            <Fill value={view.nextBooked} max={next.capacity} />
            <div className="st-actions" style={{ marginTop: 12 }}>
              <a className="st-btn" href={`#studio/coach/calendar/${next.id}`}>נוכחות ופרטים</a>
            </div>
          </section>
        ) : (
          <section className="st-card hero">
            <div className="st-big">אין אימונים קרובים</div>
            <p className="st-mut">צרו אימון ראשון ושלחו להורים קישור הרשמה.</p>
            <a className="st-btn" href="#studio/coach/calendar/new">אימון חדש</a>
          </section>
        )}
        <div className="st-kpis">
          <div className="st-kpi"><small>מתאמנים פעילים</small><b>{data.trainees.length}</b></div>
          <div className="st-kpi"><small>אימונים השבוע</small><b>{view.week.length}</b></div>
          <div className="st-kpi">
            <small>תפוסה השבוע</small>
            <b>{view.weekCap ? `${Math.round((view.weekBooked / view.weekCap) * 100)}%` : '—'}</b>
            <small>{view.weekBooked}/{view.weekCap} מקומות</small>
          </div>
          <div className="st-kpi"><small>ביטולים ב-7 ימים</small><b>{view.cancels7}</b></div>
        </div>
        <section className="st-card">
          <h2>היום</h2>
          {view.todays.length === 0 ? (
            <Empty>אין אימונים היום</Empty>
          ) : (
            view.todays.map((s) => (
              <a key={s.id} className="st-row" href={`#studio/coach/calendar/${s.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtTime(s.starts_at)}</b>
                <span className="grow">{s.title}</span>
                <span className={view.booked(s.id).length >= s.capacity ? 'st-tag red' : 'st-tag'}>
                  {view.booked(s.id).length}/{s.capacity}
                </span>
              </a>
            ))
          )}
        </section>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        <section className="st-card">
          <h2>דורש התייחסות</h2>
          {view.unmarked.length === 0 && view.often.length === 0 && <Empty>הכל מסודר ✓</Empty>}
          {view.unmarked.slice(0, 5).map((s) => (
            <a key={s.id} className="st-row" href={`#studio/coach/calendar/${s.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="grow">נוכחות לא סומנה · {s.title} {fmtDay(s.starts_at)}</span>
              <span className="st-tag amber">לסמן</span>
            </a>
          ))}
          {view.often.map(({ t, n }) => (
            <a key={t.player_id} className="st-row" href={`#studio/coach/trainees/${t.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="grow">{t.first_name} לא הגיע {n} פעמים בחודש</span>
              <span className="st-tag red">לבדוק</span>
            </a>
          ))}
        </section>
        <section className="st-card">
          <h2>פעולות מהירות</h2>
          <div className="st-actions">
            <a className="st-btn" href="#studio/coach/calendar/new">אימון חדש</a>
            <a className="st-btn ghost" href="#studio/coach/trainees/invite">הזמנת מתאמן</a>
            <a className="st-btn ghost" href="#studio/coach/trainees">מדידה או משוב</a>
          </div>
        </section>
        <Soon title="הכנסות וחובות">ספר החשבונות (כרטיסיות, מנויים, מי חייב) הוא השלב הבא. לא מוצגים כאן מספרים עד שהוא ייבנה.</Soon>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ calendar */
const attLabels: Record<string, string> = { pending: 'לא סומן', present: 'הגיע', late: 'איחר', absent: 'לא הגיע' };

function CoachCalendar({ business, openNew }: { business: Business; openNew: boolean }) {
  const { data, error, reload } = useWindowData(business.id, -7, 42);
  const [grp, setGrp] = useState<Group[]>([]);
  const [open, setOpen] = useState<string | null>(() => {
    const id = window.location.hash.split('/')[3];
    return id && id !== 'new' ? id : null;
  });
  useEffect(() => {
    loadGroups(business.id).then(setGrp).catch(() => undefined);
  }, [business.id]);
  if (error) return <ErrorLine text={error} />;
  if (!data) return <Loading />;
  const byDay = new Map<string, Session[]>();
  data.sessions.forEach((s) => {
    const k = new Date(s.starts_at).toDateString();
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  });
  const booked = (id: string) => data.bookings.filter((b) => b.session_id === id && b.status === 'booked').length;
  return (
    <div className="st-cols">
      <div style={{ display: 'grid', gap: 12 }}>
        {byDay.size === 0 && <Empty>אין אימונים בשבועות הקרובים</Empty>}
        {[...byDay.entries()].map(([k, list]) => (
          <section key={k} className="st-card">
            <h2>{fmtDay(list[0].starts_at)}</h2>
            {list.map((s) => (
              <div key={s.id}>
                <button type="button" className="st-row" style={{ width: '100%', background: 'none', border: 0, color: 'inherit', cursor: 'pointer', textAlign: 'right' }} onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                  <b style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtTime(s.starts_at)}</b>
                  <span className="grow">
                    {s.title}
                    <br />
                    <span className="st-mut">{s.venue}</span>
                  </span>
                  {s.status === 'cancelled' ? <span className="st-tag red">בוטל</span> : <span className="st-tag">{booked(s.id)}/{s.capacity}</span>}
                </button>
                {open === s.id && s.status === 'scheduled' && <SessionPanel session={s} onChanged={reload} />}
              </div>
            ))}
          </section>
        ))}
      </div>
      <NewSession business={business} groups={grp} startOpen={openNew} onCreated={reload} />
    </div>
  );
}

function SessionPanel({ session, onChanged }: { session: Session; onChanged: () => void }) {
  const [rows, setRows] = useState<{ player_id: string; player_name: string; attendance: string }[] | null>(null);
  const [error, setError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    attendance(session.id).then(setRows).catch(() => setError('טעינת הנרשמים נכשלה'));
  }, [session.id]);
  const started = new Date(session.starts_at) <= new Date();
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 12, padding: 10, margin: '4px 0 10px' }}>
      <ErrorLine text={error} />
      {!rows ? <Loading /> : rows.length === 0 ? <Empty>אין נרשמים עדיין</Empty> : rows.map((r) => (
        <div key={r.player_id} className="st-row">
          <span className="grow">{r.player_name}</span>
          <div className="st-seg" style={{ maxWidth: 260 }}>
            {(['present', 'late', 'absent'] as const).map((st) => (
              <button key={st} type="button" className={r.attendance === st ? 'on' : ''} disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const v = r.attendance === st ? 'pending' : st;
                    await markAttendance(session.id, r.player_id, v);
                    setRows((old) => old!.map((x) => (x.player_id === r.player_id ? { ...x, attendance: v } : x)));
                  } catch (e) {
                    setError(friendly(e));
                  } finally {
                    setBusy(false);
                  }
                }}>
                {attLabels[st]}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!started && (
        <div style={{ marginTop: 8 }}>
          {!cancelOpen ? (
            <button type="button" className="st-btn plain" onClick={() => setCancelOpen(true)}>ביטול האימון</button>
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
          )}
        </div>
      )}
    </div>
  );
}

function NewSession({ business, groups, startOpen, onCreated }: { business: Business; groups: Group[]; startOpen: boolean; onCreated: () => void }) {
  const tomorrow = addDays(new Date(), 1).toISOString().slice(0, 10);
  const [f, setF] = useState({ title: '', group: '', date: tomorrow, time: '17:00', minutes: 60, venue: '', capacity: 10, weeks: 1 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  return (
    <section className="st-card" id="new-session">
      <h2>אימון חדש</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        setMsg('');
        const start = new Date(`${f.date}T${f.time}`);
        if (!f.title.trim() || !f.venue.trim() || !Number.isFinite(start.getTime()) || f.capacity < 1 || f.capacity > 200 || f.minutes < 15) {
          setError('יש למלא שם, מקום, תאריך ושעה תקינים');
          return;
        }
        setBusy(true);
        try {
          for (let w = 0; w < f.weeks; w++) {
            const s = addDays(start, 7 * w);
            await createSession({
              business_id: business.id, group_id: f.group || null, title: f.title.trim(), venue: f.venue.trim(), capacity: f.capacity,
              starts_at: s.toISOString(), ends_at: new Date(s.getTime() + f.minutes * 60000).toISOString(),
            });
          }
          setMsg(f.weeks > 1 ? `נוצרו ${f.weeks} אימונים` : 'האימון נוצר');
          setF((o) => ({ ...o, title: '' }));
          onCreated();
        } catch {
          setError('יצירת האימון נכשלה');
        } finally {
          setBusy(false);
        }
      }}>
        <label>שם האימון<input autoFocus={startOpen} maxLength={120} placeholder="קבוצת חלוצים" value={f.title} onChange={set('title')} /></label>
        <div className="st-grid2">
          <label>תאריך<input type="date" value={f.date} onChange={set('date')} /></label>
          <label>שעה<input type="time" value={f.time} onChange={set('time')} /></label>
        </div>
        <div className="st-grid2">
          <label>משך (דקות)<input type="number" min={15} max={480} value={f.minutes} onChange={set('minutes')} /></label>
          <label>מקומות<input type="number" min={1} max={200} value={f.capacity} onChange={set('capacity')} /></label>
        </div>
        <label>מקום<input maxLength={250} placeholder="מגרש הדר יוסף" value={f.venue} onChange={set('venue')} /></label>
        <div className="st-grid2">
          <label>קבוצה<select value={f.group} onChange={set('group')}><option value="">פתוח לכל המתאמנים</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label>חוזר כל שבוע<select value={f.weeks} onChange={set('weeks')}>{[1, 4, 8, 12].map((n) => <option key={n} value={n}>{n === 1 ? 'פעם אחת' : `${n} שבועות`}</option>)}</select></label>
        </div>
        <button className="st-btn" disabled={busy}>{busy ? 'יוצר…' : 'יצירת אימון'}</button>
        <ErrorLine text={error} />
        {msg && <p className="st-mut" role="status" style={{ margin: 0 }}>{msg}</p>}
      </form>
    </section>
  );
}

/* ------------------------------------------------------------ trainees */
function Trainees({ business, openInvite }: { business: Business; openInvite: boolean }) {
  const [list, setList] = useState<Trainee[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    roster(business.id).then(setList).catch(() => setError('טעינת המתאמנים נכשלה'));
  }, [business.id]);
  const shown = (list ?? []).filter((t) => `${t.first_name} ${t.last_name}`.includes(q.trim()));
  return (
    <div className="st-cols">
      <section className="st-card">
        <h2>מתאמנים {list ? `· ${list.length}` : ''}</h2>
        <div className="st-form" style={{ marginBottom: 6 }}>
          <input aria-label="חיפוש מתאמן" placeholder="חיפוש" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <ErrorLine text={error} />
        {!list ? <Loading /> : shown.length === 0 ? <Empty>{list.length ? 'לא נמצא' : 'עדיין אין מתאמנים. שלחו להורים קישור הזמנה.'}</Empty> : shown.map((t) => (
          <a key={t.player_id} className="st-row" href={`#studio/coach/trainees/${t.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className="st-av" style={{ width: 32, height: 32, fontSize: 12 }}>{initials(`${t.first_name} ${t.last_name}`)}</span>
            <span className="grow">{t.first_name} {t.last_name}</span>
            <span className="st-mut">›</span>
          </a>
        ))}
      </section>
      <InviteCard business={business} highlight={openInvite} />
    </div>
  );
}

export function InviteCard({ business, highlight }: { business: Business; highlight?: boolean }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const text = `${business.name} מזמין אתכם להצטרף לאימונים ב-iPlays: ${link}`;
  return (
    <section className="st-card" style={highlight ? { outline: '2px solid var(--st-vio)' } : undefined}>
      <h2>הזמנת הורים ומתאמנים</h2>
      <p className="st-mut" style={{ marginTop: 0 }}>קישור אחד לקבוצת ה-WhatsApp. כל הורה בוחר את הילד ומאשר. הקישור בתוקף 7 ימים.</p>
      {!link ? (
        <button type="button" className="st-btn" disabled={busy} onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const token = await createInvite(business.id);
            setLink(`${window.location.origin}${window.location.pathname}#private-coach/join/${token}`);
          } catch {
            setError('יצירת הקישור נכשלה');
          } finally {
            setBusy(false);
          }
        }}>יצירת קישור הזמנה</button>
      ) : (
        <div className="st-form">
          <input readOnly value={link} aria-label="קישור הזמנה" onFocus={(e) => e.target.select()} />
          <div className="st-actions">
            <a className="st-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">שליחה ב-WhatsApp</a>
            <button type="button" className="st-btn ghost" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => undefined)}>
              {copied ? 'הועתק ✓' : 'העתקה'}
            </button>
          </div>
        </div>
      )}
      <ErrorLine text={error} />
    </section>
  );
}

function BusinessTab({ business }: { business: Business }) {
  return (
    <div className="st-cols">
      <div style={{ display: 'grid', gap: 12 }}>
        <section className="st-card">
          <h2>{business.name}</h2>
          <p className="st-mut" style={{ margin: 0 }}>בתקופת ההשקה כל היכולות פתוחות בחינם, בלי כרטיס אשראי.</p>
        </section>
        <Soon title="מחירון, כרטיסיות ומנויים">אימון בודד, כרטיסייה, מנוי חודשי וחבילות. כל הרשמה תחייב או תוריד ניקוב אוטומטית.</Soon>
        <Soon title="הכנסות וחובות">מי שילם, מי חייב, ותזכורת תשלום בלחיצה. רישום ידני (מזומן, Bit, העברה) לפני סליקה.</Soon>
      </div>
      <InviteCard business={business} />
    </div>
  );
}
