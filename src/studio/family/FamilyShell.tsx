import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Shell, Loading, ErrorLine, Empty, Flow, Jersey, type NavItem } from '../ui';
import { WorkspaceMenu, initials } from '../StudioApp';
import {
  book, devFor, familySessions, fmtDay, fmtTime, friendly, measurementSeries, myChildren, REPORT_PREFIX, sameDay, setTaskDone, tasksFor,
  type Child, type DevEntry, type HomeTask, type OpenSession,
} from '../data';
import { QuickChild } from './FamilyJoin';
import { PlayerCard } from './PlayerCard';
import { PlayerDashboard } from './Dashboard';
import { PlayerProfile } from './Profile';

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
    myChildren().then(setKids).catch(() => setError('טעינת הפרופילים נכשלה'));
    familySessions().then(setSessions).catch(() => setError('טעינת האימונים נכשלה'));
  }, [rev]);
  const child = kids?.find((k) => k.player_id === childId) ?? kids?.[0] ?? null;
  const nav: NavItem[] = [
    { id: 'home', label: 'בית', icon: 'home' },
    { id: 'calendar', label: 'יומן', icon: 'calendar' },
    { id: 'card', label: 'כרטיס שחקן', icon: 'card' },
    { id: 'profile', label: 'פרופיל', icon: 'user' },
  ];
  const active = nav.some((n) => n.id === tab) ? tab : tab === 'file' ? 'card' : 'home';

  if (error) return <Flow><ErrorLine text={error} /></Flow>;
  if (!kids) return <Flow><Loading /></Flow>;
  if (!kids.length || tab === 'add-child')
    return (
      <Flow back={kids.length ? '#studio/family/home' : '#studio'} label="פרופיל שחקן">
        <h1>{kids.length ? 'שחקן נוסף' : 'נתחיל בפרופיל של השחקן'}</h1>
        <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>הפרופיל שייך למשפחה ונשמר לאורך השנים, גם כשמחליפים מאמן או קבוצה.</p>
        <QuickChild onAdded={(c) => { saveChild(c.player_id); setChildId(c.player_id); reload(); window.location.hash = 'studio/family/home'; }} />
      </Flow>
    );

  const chips = (
    <div className="st-chips" role="tablist" aria-label="בחירת שחקן">
      {kids.map((k) => (
        <button key={k.player_id} type="button" role="tab" aria-selected={child?.player_id === k.player_id}
          className={child?.player_id === k.player_id ? 'st-chip on' : 'st-chip'}
          onClick={() => { setChildId(k.player_id); saveChild(k.player_id); }}>
          {k.shirt_number != null && <b className="st-num" style={{ fontSize: 18 }}>{k.shirt_number}</b>}
          {k.is_self ? 'אני' : k.first_name}
        </button>
      ))}
      <a className="st-chip add" href="#studio/family/add-child">+ שחקן</a>
    </div>
  );

  const first = profile?.full_name?.split(' ')[0];
  return (
    <Shell
      title={active === 'home' ? (child && !child.is_self ? `השבוע של ${child.first_name}` : `שלום${first ? ` ${first}` : ''}`) : active === 'card' ? (child?.is_self ? 'הכרטיס שלי' : 'כרטיס שחקן') : active === 'profile' ? 'פרופיל וקבוצה' : 'יומן'}
      subtitle={active === 'home' && first ? `שלום ${first}` : undefined}
      avatar={initials(profile?.full_name)}
      onAvatar={() => setMenu(true)}
      nav={nav}
      active={active}
      base="studio/family"
    >
      {active !== 'calendar' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{(kids.length > 1 || active === 'home') && chips}</div>
          {active !== 'profile' && <a className="st-chip" style={{ flex: 'none' }} href={active === 'card' ? '#studio/family/home' : '#studio/family/card'}>
            <Icon name="sync" size={15} /> {active === 'card' ? 'תצוגת הורה' : 'תצוגת שחקן'}
          </a>}
        </div>
      )}
      {active === 'calendar' ? <FamilyCalendar sessions={sessions} onChanged={reload} />
        : active === 'profile' ? child && <PlayerProfile key={child.player_id} child={child} onChanged={reload} />
        : active === 'card' ? child && <PlayerCard key={child.player_id} child={child} onChanged={reload} />
        : child && <FamilyHome child={child} sessions={sessions} onChanged={reload} />}
      {menu && <WorkspaceMenu current="family" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

function BookButton({ s, onChanged, label, className }: { s: OpenSession; onChanged: () => void; label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const full = !s.is_booked && s.booked >= s.capacity;
  return (
    <>
      <button type="button" className={className ?? (s.is_booked ? 'st-btn ghost' : 'st-btn')} disabled={busy || full}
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
        {label ?? (s.is_booked ? 'ביטול הרשמה' : full ? 'מלא' : 'הרשמה')}
      </button>
      <ErrorLine text={error} />
    </>
  );
}

/** Coming / not coming, one tap. "Not coming" frees the seat for someone else. */
function Attend({ s, onChanged }: { s: OpenSession; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <div className="st-seg" role="group" aria-label="הגעה לאימון">
        <button type="button" className="yes" aria-pressed="true"><Icon name="check" size={17} /> מגיע</button>
        <button type="button" aria-pressed="false" disabled={busy} onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await book(s.session_id, s.player_id, false);
            onChanged();
          } catch (e) {
            setError(friendly(e));
          } finally {
            setBusy(false);
          }
        }}>{busy ? 'מעדכן…' : 'לא מגיע'}</button>
      </div>
      <ErrorLine text={error} />
    </>
  );
}

function whenLabel(iso: string) {
  const d = new Date(iso);
  const min = Math.round((d.getTime() - Date.now()) / 60000);
  if (sameDay(d, new Date())) return min <= 0 ? 'עכשיו' : min < 60 ? `היום · בעוד ${min} דק׳` : `היום · בעוד ${Math.round(min / 60)} שע׳`;
  return fmtDay(iso);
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
  const open = mine.filter((s) => !s.is_booked).slice(0, 5);
  const todo = (tasks ?? []).filter((t) => !t.done).slice(0, 4);
  const report = (dev ?? []).find((d) => d.kind === 'feedback' && d.title.startsWith(REPORT_PREFIX)) ?? (dev ?? []).find((d) => d.kind === 'feedback');
  const latest = (dev ?? []).find((d) => d.kind === 'measurement');
  const series = latest ? measurementSeries(dev ?? []).find((s) => s.title === latest.title) : undefined;
  const pb = series && series.pts.length > 1 && latest && latest.measured_value === series.best ? series : undefined;
  const who = child.is_self ? '' : ` של ${child.first_name}`;

  if (!sessions) return <Loading />;
  return (
    <div className="st-cols">
      <div>
        <PlayerDashboard child={child} dev={dev} tasks={tasks} />
        {next ? (
          <section className="st-hero" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ display: 'grid', gap: 4 }}>
                <span className="st-tag sky" style={{ justifySelf: 'start' }}>{whenLabel(next.starts_at)}</span>
                <b style={{ fontSize: 19, fontWeight: 800 }}><span className="st-num" style={{ fontSize: 26 }}>{fmtTime(next.starts_at)}</span> · {next.title}</b>
                <span className="st-mut" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="pin" size={15} />{next.venue} · {next.business_name}</span>
              </div>
              <a className="st-btn line" style={{ minHeight: 44, width: 44, padding: 0, flex: 'none' }} aria-label="ניווט למגרש"
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(next.venue)}`} target="_blank" rel="noreferrer"><Icon name="navigate" size={20} /></a>
            </div>
            <Attend s={next} onChanged={onChanged} />
          </section>
        ) : (
          <section className="st-hero">
            <div className="st-big">אין אימון קרוב{who}</div>
            <small>{mine.length ? 'אפשר להירשם לאחד האימונים כאן למטה.' : 'כשהמאמן ישלח קישור, האימונים שלו יופיעו כאן.'}</small>
          </section>
        )}
        {open.length > 0 && (
          <section className="st-sec">
            <h2>פתוח להרשמה</h2>
            {open.map((s) => {
              const left = s.capacity - s.booked;
              return (
                <div key={s.session_id} className="st-card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ display: 'grid', flex: 1, minWidth: 140 }}>
                    <b style={{ fontSize: 16 }}>{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)}</b>
                    <span className="st-mut">{s.title} · {s.business_name}</span>
                  </span>
                  <span className={left <= 0 ? 'st-tag muted' : left <= 2 ? 'st-tag amber' : 'st-tag'}>{left <= 0 ? 'מלא' : `נשארו ${left}`}</span>
                  <BookButton s={s} onChanged={onChanged} />
                </div>
              );
            })}
          </section>
        )}
      </div>
      <div>
        {(report || pb) && (
          <a className="st-card" href="#studio/family/card" style={{ display: 'grid', gap: 10, textDecoration: 'none', color: 'inherit' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 16 }}>מהמאמן</b>
              {report && <span className="st-mut">{new Date(report.recorded_at).toLocaleDateString('he-IL')}</span>}
            </div>
            {pb && latest && (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span className="st-mut">{latest.title}</span>
                <b className="st-num" style={{ fontSize: 30 }}>{latest.measured_value}</b>
                <span className="st-mut">{latest.unit}</span>
                <span className="st-pb" style={{ marginInlineStart: 'auto' }}><Icon name="trophy" size={15} /> שיא אישי</span>
              </div>
            )}
            {report && <ReportNotes notes={report.notes} />}
            {todo[0] && <div style={{ fontSize: 15 }}><b>לשבוע הבא:</b> {todo[0].title}</div>}
            <b style={{ color: 'var(--st-vio-ink)', fontSize: 14 }}>לכרטיס השחקן ←</b>
          </a>
        )}
        <section className="st-card">
          <h2>תרגול בבית</h2>
          {!tasks ? <Loading /> : todo.length === 0 ? <Empty>אין משימות פתוחות</Empty> : todo.map((t) => (
            <TaskRow key={t.id} t={t} onDone={() => setTasks((o) => o!.map((x) => (x.id === t.id ? { ...x, done: true } : x)))} />
          ))}
        </section>
      </div>
    </div>
  );
}

/** Report notes: first line is the focus tags ("a · b · c"), the rest is the coach's own words. */
export function ReportNotes({ notes, dark }: { notes: string; dark?: boolean }) {
  const [tags, ...rest] = notes.split('\n');
  const list = tags.includes(' · ') || rest.length ? tags.split(' · ').filter(Boolean) : [];
  const text = list.length ? rest.join('\n') : notes;
  return (
    <>
      {list.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {list.map((t) => <span key={t} className="st-tag navy" style={dark ? { background: 'rgba(255,255,255,.1)' } : undefined}>{t}</span>)}
        </div>
      )}
      {text && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{text}</p>}
    </>
  );
}

function TaskRow({ t, onDone }: { t: HomeTask; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="st-row">
      <span className="grow" style={{ display: 'grid' }}>
        <b>{t.title}</b>
        {(t.repetitions || t.instructions) && <span className="st-mut">{[t.repetitions, t.instructions].filter(Boolean).join(' · ')}</span>}
      </span>
      <button type="button" className={t.done ? 'st-btn line' : 'st-btn'} disabled={busy || t.done}
        onClick={async () => {
          setBusy(true);
          try {
            await setTaskDone(t.id, true);
            onDone();
          } finally {
            setBusy(false);
          }
        }}>{t.done ? 'בוצע' : 'עשיתי'}</button>
    </div>
  );
}

function FamilyCalendar({ sessions, onChanged }: { sessions: OpenSession[] | null; onChanged: () => void }) {
  if (!sessions) return <Loading />;
  const booked = sessions.filter((s) => s.is_booked);
  return (
    <section className="st-card">
      <h2>האימונים שנרשמתם אליהם</h2>
      {booked.length === 0 ? <Empty>אין הרשמות קרובות</Empty> : booked.map((s) => (
        <div key={s.session_id + s.player_id} className="st-row" style={{ flexWrap: 'wrap' }}>
          <Jersey number={null} name={s.player_name} />
          <span className="grow" style={{ display: 'grid' }}>
            <b>{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)}</b>
            <span className="st-mut">{s.player_name.split(' ')[0]} · {s.title} · {s.venue}</span>
          </span>
          <BookButton s={s} onChanged={onChanged} label="ביטול" className="st-btn line" />
        </div>
      ))}
    </section>
  );
}
