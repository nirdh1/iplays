import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Shell, Loading, ErrorLine, Empty, Soon, Fill, type NavItem } from '../ui';
import { WorkspaceMenu, initials } from '../StudioApp';
import {
  addChild, book, devFor, familySessions, fmtDay, fmtTime, friendly, myChildren, sameDay, setTaskDone, tasksFor,
  type Child, type DevEntry, type HomeTask, type OpenSession,
} from '../data';
import { DevList, MeasurementCharts } from '../Progress';

const CHILD_KEY = 'iplays.studio.child';
function readChild() {
  try {
    return localStorage.getItem(CHILD_KEY);
  } catch {
    return null;
  }
}
function saveChild(id: string) {
  try {
    localStorage.setItem(CHILD_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

export function FamilyShell({ tab }: { tab: string; param: string }) {
  const { profile } = useAuth();
  const [kids, setKids] = useState<Child[] | null>(null);
  const [childId, setChildId] = useState<string | null>(readChild());
  const [sessions, setSessions] = useState<OpenSession[] | null>(null);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    myChildren().then(setKids).catch(() => setError('טעינת הילדים נכשלה'));
    familySessions().then(setSessions).catch(() => setError('טעינת האימונים נכשלה'));
  }, [rev]);
  const child = kids?.find((k) => k.player_id === childId) ?? kids?.[0] ?? null;
  const name = child ? (child.is_self ? 'שלי' : `של ${child.first_name}`) : '';
  const nav: NavItem[] = [
    { id: 'home', label: 'בית', icon: 'home' },
    { id: 'calendar', label: 'יומן', icon: 'calendar' },
    { id: 'file', label: child ? `התיק ${name}` : 'התיק', icon: 'career' },
    { id: 'messages', label: 'הודעות', icon: 'chat' },
  ];
  const active = nav.some((n) => n.id === tab) ? tab : 'home';

  let body;
  if (error) body = <ErrorLine text={error} />;
  else if (!kids) body = <Loading />;
  else if (!kids.length || tab === 'add-child') body = <AddChild first={!kids.length} onAdded={(id) => { saveChild(id); setChildId(id); reload(); window.location.hash = 'studio/family/home'; }} />;
  else if (active === 'calendar') body = <FamilyCalendar sessions={sessions} onChanged={reload} />;
  else if (active === 'file') body = child && <ChildFile child={child} />;
  else if (active === 'messages')
    body = (
      <>
        <Soon title="הודעות מהמאמנים">שרשור עם כל מאמן והודעות לקבוצת האימון, במקום קבוצות WhatsApp.</Soon>
        <section className="st-card"><p className="st-mut" style={{ margin: 0 }}>עד אז, ביטולים ושינויים באימונים מגיעים כהתראה בפעמון של האפליקציה.</p></section>
      </>
    );
  else body = child && <FamilyHome child={child} sessions={sessions} onChanged={reload} />;

  return (
    <Shell
      title={active === 'home' ? `שלום ${profile?.full_name?.split(' ')[0] ?? ''}` : nav.find((n) => n.id === active)!.label}
      avatar={initials(profile?.full_name)}
      onAvatar={() => setMenu(true)}
      nav={nav}
      active={active}
      base="studio/family"
    >
      {kids && kids.length > 0 && tab !== 'add-child' && active !== 'calendar' && active !== 'messages' && (
        <div className="st-chips" role="tablist" aria-label="בחירת ילד">
          {kids.map((k) => (
            <button key={k.player_id} type="button" role="tab" aria-selected={child?.player_id === k.player_id}
              className={child?.player_id === k.player_id ? 'st-chip on' : 'st-chip'}
              onClick={() => { setChildId(k.player_id); saveChild(k.player_id); }}>
              {k.is_self ? 'אני' : k.first_name}
            </button>
          ))}
          <a className="st-chip" href="#studio/family/add-child" style={{ textDecoration: 'none' }}>+ ילד</a>
        </div>
      )}
      {body}
      {menu && <WorkspaceMenu current="family" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

function AddChild({ first, onAdded }: { first: boolean; onAdded: (id: string) => void }) {
  const [f, setF] = useState({ first: '', last: '', year: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className={first ? 'st-card hero' : 'st-card'}>
      <div className="st-big">{first ? 'נתחיל בפרופיל של הילד' : 'הוספת ילד'}</div>
      <p className="st-mut">הפרופיל שייך למשפחה ונשמר לאורך השנים, גם כשמחליפים מאמן או קבוצה.</p>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        const y = f.year ? Number(f.year) : null;
        if (!f.first.trim() || (y !== null && (!Number.isInteger(y) || y < 2000 || y > new Date().getFullYear()))) {
          setError('יש למלא שם פרטי ושנת לידה תקינה');
          return;
        }
        setBusy(true);
        setError('');
        try {
          onAdded(await addChild(f.first.trim(), f.last.trim(), y));
        } catch {
          setError('השמירה נכשלה');
          setBusy(false);
        }
      }}>
        <div className="st-grid2">
          <label>שם פרטי<input maxLength={40} value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></label>
          <label>שם משפחה<input maxLength={40} value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></label>
        </div>
        <label>שנת לידה<input inputMode="numeric" maxLength={4} placeholder="2015" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></label>
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
        <ErrorLine text={error} />
        {!first && <a href="#studio/family/home" className="st-btn plain" style={{ textAlign: 'center' }}>ביטול</a>}
      </form>
    </section>
  );
}

function BookButton({ s, onChanged }: { s: OpenSession; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const full = !s.is_booked && s.booked >= s.capacity;
  return (
    <>
      <button type="button" className={s.is_booked ? 'st-btn ghost' : 'st-btn'} disabled={busy || full}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await book(s.session_id, s.player_id, !s.is_booked);
            onChanged();
          } catch (e) {
            setError(friendly(e));
          } finally {
            setBusy(false);
          }
        }}>
        {s.is_booked ? 'ביטול הרשמה' : full ? 'מלא' : 'הרשמה'}
      </button>
      <ErrorLine text={error} />
    </>
  );
}

function FamilyHome({ child, sessions, onChanged }: { child: Child; sessions: OpenSession[] | null; onChanged: () => void }) {
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  useEffect(() => {
    setTasks(null);
    setDev(null);
    tasksFor(child.player_id).then(setTasks).catch(() => setTasks([]));
    devFor(child.player_id).then(setDev).catch(() => setDev([]));
  }, [child.player_id]);
  const mine = useMemo(() => (sessions ?? []).filter((s) => s.player_id === child.player_id), [sessions, child.player_id]);
  const next = mine.find((s) => s.is_booked);
  const open = mine.filter((s) => !s.is_booked).slice(0, 6);
  const todo = (tasks ?? []).filter((t) => !t.done).slice(0, 5);
  const feedback = (dev ?? []).find((d) => d.kind === 'feedback' || d.kind === 'strength' || d.kind === 'improvement');
  const who = child.is_self ? '' : ` של ${child.first_name}`;

  if (!sessions) return <Loading />;
  return (
    <div className="st-cols">
      <div style={{ display: 'grid', gap: 12 }}>
        {next ? (
          <section className="st-card hero">
            <small>האימון הבא{who} · {sameDay(new Date(next.starts_at), new Date()) ? 'היום' : fmtDay(next.starts_at)}</small>
            <div className="st-big">{fmtTime(next.starts_at)} · {next.title}</div>
            <small>{next.business_name} · {next.venue}</small>
            <div className="st-actions" style={{ marginTop: 12 }}>
              <a className="st-btn" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(next.venue)}`} target="_blank" rel="noreferrer">ניווט</a>
              <BookButton s={next} onChanged={onChanged} />
            </div>
          </section>
        ) : (
          <section className="st-card hero">
            <div className="st-big">אין אימון קרוב{who}</div>
            <small>{mine.length ? 'אפשר להירשם לאחד האימונים הפתוחים.' : 'כשהמאמן ישלח לכם קישור הזמנה, האימונים שלו יופיעו כאן.'}</small>
          </section>
        )}
        <section className="st-card">
          <h2>פתוח להרשמה</h2>
          {open.length === 0 ? <Empty>אין כרגע אימונים פתוחים</Empty> : open.map((s) => (
            <div key={s.session_id} className="st-row" style={{ flexWrap: 'wrap' }}>
              <span className="grow">
                <b>{fmtDay(s.starts_at)} {fmtTime(s.starts_at)}</b> · {s.title}
                <br />
                <span className="st-mut">{s.business_name} · {s.venue}</span>
                <Fill value={s.booked} max={s.capacity} />
              </span>
              <span className={s.capacity - s.booked <= 2 ? 'st-tag amber' : 'st-tag'}>
                {s.booked >= s.capacity ? 'מלא' : `נותרו ${s.capacity - s.booked}`}
              </span>
              <BookButton s={s} onChanged={onChanged} />
            </div>
          ))}
        </section>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        <section className="st-card">
          <h2>תרגול בבית</h2>
          {!tasks ? <Loading /> : todo.length === 0 ? <Empty>אין משימות פתוחות</Empty> : todo.map((t) => <TaskRow key={t.id} t={t} onDone={() => setTasks((o) => o!.map((x) => (x.id === t.id ? { ...x, done: true } : x)))} />)}
        </section>
        <section className="st-card">
          <h2>מהמאמן</h2>
          {!dev ? <Loading /> : feedback ? (
            <>
              <b>{feedback.title}</b>
              {feedback.notes && <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{feedback.notes}</p>}
              <div className="st-mut">{new Date(feedback.recorded_at).toLocaleDateString('he-IL')}</div>
            </>
          ) : <Empty>עוד אין משוב</Empty>}
          <a href="#studio/family/file" className="st-btn ghost" style={{ display: 'inline-block', marginTop: 8 }}>לתיק המלא</a>
        </section>
        <Soon title="תשלומים">יתרת כרטיסייה ותשלומים פתוחים למאמן יופיעו כאן.</Soon>
      </div>
    </div>
  );
}

function TaskRow({ t, onDone }: { t: HomeTask; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="st-row" style={{ cursor: 'pointer' }}>
      <input type="checkbox" checked={t.done} disabled={busy || t.done} style={{ width: 22, height: 22 }}
        onChange={async () => {
          setBusy(true);
          try {
            await setTaskDone(t.id, true);
            onDone();
          } finally {
            setBusy(false);
          }
        }} />
      <span className="grow"><b>{t.title}</b>{t.repetitions && <span className="st-mut"> · {t.repetitions}</span>}{t.instructions && <div className="st-mut">{t.instructions}</div>}</span>
    </label>
  );
}

function FamilyCalendar({ sessions, onChanged }: { sessions: OpenSession[] | null; onChanged: () => void }) {
  if (!sessions) return <Loading />;
  const booked = sessions.filter((s) => s.is_booked);
  return (
    <>
      <section className="st-card">
        <h2>האימונים שנרשמתם אליהם</h2>
        {booked.length === 0 ? <Empty>אין הרשמות קרובות</Empty> : booked.map((s) => (
          <div key={s.session_id + s.player_id} className="st-row" style={{ flexWrap: 'wrap' }}>
            <span className="grow">
              <b>{fmtDay(s.starts_at)} {fmtTime(s.starts_at)}</b> · {s.title}
              <br />
              <span className="st-mut">{s.player_name} · {s.business_name} · {s.venue}</span>
            </span>
            <BookButton s={s} onChanged={onChanged} />
          </div>
        ))}
      </section>
      <Soon title="יומן מאוחד">משחקי ליגה ואימוני הקבוצה מהאפליקציה הקיימת יצטרפו ליומן הזה.</Soon>
    </>
  );
}

function ChildFile({ child }: { child: Child }) {
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [tab, setTab] = useState<'progress' | 'goals' | 'practice' | 'career'>('progress');
  useEffect(() => {
    setDev(null);
    setTasks(null);
    devFor(child.player_id).then(setDev).catch(() => setDev([]));
    tasksFor(child.player_id).then(setTasks).catch(() => setTasks([]));
  }, [child.player_id]);
  const done = (tasks ?? []).filter((t) => t.done).length;
  return (
    <>
      <div className="st-seg" role="tablist">
        {([['progress', 'התקדמות'], ['goals', 'יעדים ומשובים'], ['practice', 'תרגול'], ['career', 'קריירה']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'progress' && (
        <section className="st-card">
          <h2>מדידות</h2>
          <p className="st-mut" style={{ marginTop: 0 }}>{child.is_self ? 'אתה מושווה' : `${child.first_name} מושווה`} רק לעצמו. החץ למעלה תמיד אומר שיפור.</p>
          {dev ? <MeasurementCharts entries={dev} /> : <Loading />}
        </section>
      )}
      {tab === 'goals' && <section className="st-card">{dev ? <DevList entries={dev} kinds={['goal', 'strength', 'improvement', 'feedback']} /> : <Loading />}</section>}
      {tab === 'practice' && (
        <section className="st-card">
          <h2>תרגול בבית {tasks ? `· ${done}/${tasks.length} בוצעו` : ''}</h2>
          {!tasks ? <Loading /> : tasks.length === 0 ? <Empty>אין משימות</Empty> : tasks.map((t) => (
            <div key={t.id} className="st-row">
              <span className="grow"><b>{t.title}</b>{t.repetitions && <span className="st-mut"> · {t.repetitions}</span>}</span>
              <span className={t.done ? 'st-tag green' : 'st-tag'}>{t.done ? 'בוצע' : 'פתוח'}</span>
            </div>
          ))}
        </section>
      )}
      {tab === 'career' && (
        <>
          <section className="st-card">
            <h2>קבוצות</h2>
            {child.team_names.length ? child.team_names.map((n) => <div key={n} className="st-row">{n}</div>) : <Empty>לא משויך לקבוצה</Empty>}
            <a href={`#career/${child.player_id}`} className="st-btn ghost" style={{ display: 'inline-block', marginTop: 8 }}>דף הקריירה הקיים</a>
          </section>
          <Soon title="ציר זמן של הקריירה">קבוצות, מאמנים, עונות, משחקים והישגים בציר אחד, שנשמר גם כשמחליפים מאמן או מועדון.</Soon>
        </>
      )}
    </>
  );
}
