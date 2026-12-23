import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Shell, Loading, ErrorLine, Empty, Flow, type NavItem } from '../ui';
import { WorkspaceMenu, initials } from '../StudioApp';
import { rememberWorkspace } from '../access';
import {
  book, devFor, myWaitlist, setWaitlist, familyFixed, familyRides, familySessions, startOfWeek, familyTeamEvents, fmtDay, fmtTime, friendly, measurementSeries, myChildren, REPORT_PREFIX, sameDay,
  addDays, familyEvents, kindLabel, toneOf, type PlayerEvent, setTeamAttendance, tasksFor,
  type Child, type DevEntry, type HomeTask, type OpenSession, type TeamItem,
} from '../data';
import { QuickChild } from './FamilyJoin';
import { PlayerCard } from './PlayerCard';
import { FamilyCards } from './Cards';
import { FamilyMessages, MessagesCard } from './Messages';
import { TimeGrid, Sheet } from '../TimeGrid';
import { EventForm } from './Events';
import { SessionRides } from './Rides';
import { lateText, SlotPicker, usePolicies } from './Booking';
import { PlayerDashboard } from './Dashboard';
import { HealthNudge } from './Health';
import { PeerRhythmCard } from './PeerRhythm';
import { PlayerProfile } from './Profile';
import { GamesCard } from './Games';
import { FamilyTask, answered } from '../coach/Homework';
import { venueText, WazeButton } from '../venue';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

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
  const [team, setTeam] = useState<TeamItem[]>([]);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    myChildren().then(setKids).catch(() => setError(tx('studio.family.FamilyShell.0')));
    familySessions().then(setSessions).catch(() => setError(tx('studio.family.FamilyShell.1')));
    familyTeamEvents(28).then(setTeam).catch(() => setTeam([]));
  }, [rev]);
  const child = kids?.find((k) => k.player_id === childId) ?? kids?.[0] ?? null;
  const nav: NavItem[] = [
    { id: 'home', label: tx('studio.family.FamilyShell.2'), icon: 'home' },
    { id: 'calendar', label: tx('studio.family.FamilyShell.3'), icon: 'calendar' },
    { id: 'card', label: tx('studio.family.FamilyShell.4'), icon: 'card' },
    { id: 'profile', label: tx('studio.family.FamilyShell.5'), icon: 'user' },
  ];
  const active = nav.some((n) => n.id === tab) || tab === 'messages' ? tab : tab === 'file' ? 'card' : 'home';

  if (error) return <Flow><ErrorLine text={error} /></Flow>;
  if (!kids) return <Flow><Loading /></Flow>;
  if (!kids.length || tab === 'add-child')
    return (
      <>
        {/* never a dead end: the menu (switch to the coach side, own details, sign out) and the way back to the role choice */}
        <Flow back={kids.length ? '#studio/family/home' : '#studio/start'} label={tx('studio.family.FamilyShell.6')}
          right={<button type="button" className="st-btn plain" onClick={() => setMenu(true)}>{tx('studio.family.FamilyShell.95')}</button>}>
          <h1>{kids.length ? tx('studio.family.FamilyShell.7') : tx('studio.family.FamilyShell.8')}</h1>
          <p className="st-mut" style={{ margin: 0, fontSize: 16 }}>{tx('studio.family.FamilyShell.9')}</p>
          <QuickChild onAdded={(c) => { saveChild(c.player_id); setChildId(c.player_id); reload(); window.location.hash = 'studio/family/home'; }} />
          {!kids.length && (
            <a className="st-btn plain" href="#studio/coach" onClick={() => rememberWorkspace('coach')}>{tx('studio.family.FamilyShell.96')}</a>
          )}
        </Flow>
        {menu && <WorkspaceMenu current="family" onClose={() => setMenu(false)} />}
      </>
    );

  const chips = (
    <div className="st-chips" role="tablist" aria-label={tx('studio.family.FamilyShell.10')}>
      {kids.map((k) => (
        <button key={k.player_id} type="button" role="tab" aria-selected={child?.player_id === k.player_id}
          className={child?.player_id === k.player_id ? 'st-chip on' : 'st-chip'}
          onClick={() => { setChildId(k.player_id); saveChild(k.player_id); }}>
          {k.shirt_number != null && <b className="st-num" style={{ fontSize: 18 }}>{k.shirt_number}</b>}
          {k.is_self ? tx('studio.family.FamilyShell.11') : k.first_name}
        </button>
      ))}
      <a className="st-chip add" href="#studio/family/add-child">{tx('studio.family.FamilyShell.12')}</a>
    </div>
  );

  const first = profile?.full_name?.split(' ')[0];
  return (
    <Shell
      title={active === 'home' ? (child && !child.is_self ? tx('studio.family.FamilyShell.13', { v0: child.first_name }) : tx('studio.family.FamilyShell.14', { v0: first ? ` ${first}` : '' })) : active === 'card' ? (child?.is_self ? tx('studio.family.FamilyShell.15') : tx('studio.family.FamilyShell.4')) : active === 'profile' ? tx('studio.family.FamilyShell.16') : active === 'messages' ? tx('studio.family.FamilyShell.17') : tx('studio.family.FamilyShell.3')}
      subtitle={active === 'home' && first ? tx('studio.family.FamilyShell.18', { v0: first }) : undefined}
      avatar={initials(profile?.full_name)}
      onAvatar={() => setMenu(true)}
      nav={nav}
      active={active}
      base="studio/family"
    >
      {active !== 'calendar' && active !== 'messages' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{(kids.length > 1 || active === 'home') && chips}</div>
          {active !== 'profile' && <a className="st-chip" style={{ flex: 'none' }} href={active === 'card' ? '#studio/family/home' : '#studio/family/card'}>
            <Icon name="sync" size={15} /> {active === 'card' ? tx('studio.family.FamilyShell.19') : tx('studio.family.FamilyShell.20')}
          </a>}
        </div>
      )}
      {active === 'messages' ? <FamilyMessages />
        : active === 'calendar' ? <FamilyCalendar sessions={sessions} team={team} kids={kids} child={child?.player_id ?? null} onChanged={reload} />
        : active === 'profile' ? child && <PlayerProfile key={child.player_id} child={child} onChanged={reload} />
        : active === 'card' ? child && <PlayerCard key={child.player_id} child={child} onChanged={reload} />
        : child && <FamilyHome child={child} sessions={sessions} team={team} onChanged={reload} />}
      {menu && <WorkspaceMenu current="family" onClose={() => setMenu(false)} />}
    </Shell>
  );
}

function BookButton({ s, onChanged, label, className, waitPlace }: { s: OpenSession; onChanged: () => void; label?: string; className?: string; waitPlace?: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const policies = usePolicies();
  const full = !s.is_booked && s.booked >= s.capacity;
  const late = s.is_booked ? lateText(s, policies) : null;
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await f();
      setAsk(false);
      onChanged();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  if (full) {
    return (
      <>
        <button type="button" className={waitPlace ? 'st-btn ghost' : 'st-btn line'} disabled={busy}
          onClick={() => run(() => setWaitlist(s.session_id, s.player_id, !waitPlace))}>
          {waitPlace ? tx('studio.family.FamilyShell.21', { v0: waitPlace }) : tx('studio.family.FamilyShell.22')}
        </button>
        <ErrorLine text={error} />
      </>
    );
  }
  if (ask && late) {
    return (
      <div style={{ display: 'grid', gap: 6, flexBasis: '100%' }}>
        <span className="st-mut" style={{ color: 'var(--st-gold)' }}>{late}</span>
        <div className="st-actions">
          <button type="button" className="st-btn line" disabled={busy} onClick={() => run(() => book(s.session_id, s.player_id, false))}>{tx('studio.family.FamilyShell.23')}</button>
          <button type="button" className="st-btn plain" onClick={() => setAsk(false)}>{tx('studio.family.FamilyShell.24')}</button>
        </div>
        <ErrorLine text={error} />
      </div>
    );
  }
  return (
    <>
      <button type="button" className={className ?? (s.is_booked ? 'st-btn ghost' : 'st-btn')} disabled={busy}
        onClick={() => (late ? setAsk(true) : run(() => book(s.session_id, s.player_id, !s.is_booked)))}>
        {label ?? (s.is_booked ? tx('studio.family.FamilyShell.25') : tx('studio.family.FamilyShell.26'))}
      </button>
      <ErrorLine text={error} />
    </>
  );
}
function Attend({ s, onChanged }: { s: OpenSession; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const late = lateText(s, usePolicies());
  const cancel = async () => {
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
  };
  return (
    <>
      <div className="st-seg" role="group" aria-label={tx('studio.family.FamilyShell.27')}>
        <button type="button" className="yes" aria-pressed="true"><Icon name="check" size={17} />{' '}{tx('studio.family.FamilyShell.28')}</button>
        <button type="button" aria-pressed="false" disabled={busy} onClick={() => (late && !ask ? setAsk(true) : cancel())}>{busy ? tx('studio.family.FamilyShell.29') : ask ? tx('studio.family.FamilyShell.23') : tx('studio.family.FamilyShell.30')}</button>
      </div>
      {ask && late && <span className="st-mut" style={{ color: 'var(--st-gold)' }}>{late}</span>}
      <ErrorLine text={error} />
    </>
  );
}

function whenLabel(iso: string) {
  const d = new Date(iso);
  const min = Math.round((d.getTime() - Date.now()) / 60000);
  if (sameDay(d, new Date())) return min <= 0 ? tx('studio.family.FamilyShell.31') : min < 60 ? tx('studio.family.FamilyShell.32', { v0: min }) : tx('studio.family.FamilyShell.33', { v0: Math.round(min / 60) });
  return fmtDay(iso);
}

function FamilyHome({ child, sessions, team, onChanged }: { child: Child; sessions: OpenSession[] | null; team: TeamItem[]; onChanged: () => void }) {
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  const [waits, setWaits] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    myWaitlist().then((r) => setWaits(new Map(r.map((x) => [x.session_id + x.player_id, x.place])))).catch(() => undefined);
  }, [sessions]);
  useEffect(() => {
    setTasks(null);
    setDev(null);
    tasksFor(child.player_id).then(setTasks).catch(() => setTasks([]));
    devFor(child.player_id).then(setDev).catch(() => setDev([]));
  }, [child.player_id]);
  const mine = useMemo(() => (sessions ?? []).filter((s) => s.player_id === child.player_id), [sessions, child.player_id]);
  const next = mine.find((s) => s.is_booked);
  const nextTeam = team.find((e) => e.player_id === child.player_id && !e.canceled && new Date(e.starts_at).getTime() > Date.now() - 2 * 3600e3);
  const open = mine.filter((s) => !s.is_booked).slice(0, 5);
  const todo = (tasks ?? []).filter((t) => !t.done).slice(0, 4);
  const report = (dev ?? []).find((d) => d.kind === 'feedback' && d.title.startsWith(REPORT_PREFIX)) ?? (dev ?? []).find((d) => d.kind === 'feedback');
  const latest = (dev ?? []).find((d) => d.kind === 'measurement');
  const series = latest ? measurementSeries(dev ?? []).find((s) => s.title === latest.title) : undefined;
  const pb = series && series.pts.length > 1 && latest && latest.measured_value === series.best ? series : undefined;
  const who = child.is_self ? '' : tx('studio.family.FamilyShell.34', { v0: child.first_name });

  if (!sessions) return <Loading />;
  return (
    <div className="st-cols">
      <div>
        <PlayerDashboard child={child} dev={dev} tasks={tasks} />
        <HealthNudge child={child} />
        <PeerRhythmCard child={child} canBook={open.length > 0} />
        <div className="st-next2">
          {[
            { k: 'team' as const, at: nextTeam?.starts_at },
            { k: 'solo' as const, at: next?.starts_at },
          ].sort((x, y) => (x.at ?? '9') < (y.at ?? '9') ? -1 : 1).map(({ k }) => k === 'team' ? (
            nextTeam ? <TeamHero key="team" e={nextTeam} onChanged={onChanged} /> : (
              <section key="team" className="st-card st-ev team" style={{ display: 'grid', gap: 6 }}>
                <span className="st-kind team" style={{ justifySelf: 'start' }}><Icon name="shield" size={13} />{' '}{tx('studio.family.FamilyShell.35')}</span>
                <b>{tx('studio.family.FamilyShell.36')}{who}</b>
                <a href="#studio/family/profile" style={{ fontSize: 14, fontWeight: 700 }}>{child.team_names.length ? tx('studio.family.FamilyShell.37') : tx('studio.family.FamilyShell.38')}</a>
              </section>
            )
          ) : next ? (
            <section key="solo" className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className="st-kind solo" style={{ background: 'rgba(0,0,0,.3)', color: '#d9ccff' }}><Icon name="whistle" size={13} />{' '}{tx('studio.family.FamilyShell.39')}</span>
                    <span className="st-tag sky">{whenLabel(next.starts_at)}</span>
                  </div>
                  <b style={{ fontSize: 19, fontWeight: 800 }}><span className="st-num" style={{ fontSize: 26 }}>{fmtTime(next.starts_at)}</span> · {next.title}</b>
                  <span className="st-mut" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="pin" size={15} />{venueText(next.venue)} · {next.business_name}</span>
                  {next.note && <span className="st-note"><b>{tx('studio.family.FamilyShell.40')}</b> {next.note}</span>}
{next.topic && <span className="st-mut st-topic"><b>{tx('studio.family.FamilyShell.41')}</b> {next.topic}</span>}
                </div>
                <WazeButton compact venue={next.venue} />
              </div>
              <Attend s={next} onChanged={onChanged} />
            </section>
          ) : (
            <section key="solo" className="st-card st-ev solo" style={{ display: 'grid', gap: 6 }}>
              <span className="st-kind solo" style={{ justifySelf: 'start' }}><Icon name="whistle" size={13} />{' '}{tx('studio.family.FamilyShell.39')}</span>
              <b>{tx('studio.family.FamilyShell.42')}{who}</b>
              <span className="st-mut">{mine.length ? tx('studio.family.FamilyShell.43') : tx('studio.family.FamilyShell.44')}</span>
            </section>
          ))}
        </div>
        {open.length > 0 && (
          <section className="st-sec" id="open-sessions" style={{ scrollMarginTop: 12 }}>
            <h2>{tx('studio.family.FamilyShell.45')}</h2>
            {open.map((s) => {
              const left = s.capacity - s.booked;
              return (
                <div key={s.session_id} className="st-card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ display: 'grid', flex: 1, minWidth: 140 }}>
                    <b style={{ fontSize: 16 }}>{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)}</b>
                    <span className="st-mut">{s.title} · {s.business_name}</span>
                    {s.note && <span className="st-note"><b>{tx('studio.family.FamilyShell.40')}</b> {s.note}</span>}
{s.topic && <span className="st-mut st-topic"><b>{tx('studio.family.FamilyShell.41')}</b> {s.topic}</span>}
                  </span>
                  <span className={left <= 0 ? 'st-tag muted' : left <= 2 ? 'st-tag amber' : 'st-tag'}>{left <= 0 ? tx('studio.family.FamilyShell.46') : tx('studio.family.FamilyShell.47', { v0: left })}</span>
                  <BookButton s={s} onChanged={onChanged} waitPlace={waits.get(s.session_id + s.player_id)} />
                </div>
              );
            })}
          </section>
        )}
        <SlotPicker playerId={child.player_id} firstName={child.first_name} onBooked={onChanged} />
      </div>
      <div>
        {(report || pb) && (
          <a className="st-card" href="#studio/family/card" style={{ display: 'grid', gap: 10, textDecoration: 'none', color: 'inherit' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 16 }}>{tx('studio.family.FamilyShell.48')}</b>
              {report && <span className="st-mut">{new Date(report.recorded_at).toLocaleDateString(intlLocale())}</span>}
            </div>
            {pb && latest && (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span className="st-mut">{latest.title}</span>
                <b className="st-num" style={{ fontSize: 30 }}>{latest.measured_value}</b>
                <span className="st-mut">{latest.unit}</span>
                <span className="st-pb" style={{ marginInlineStart: 'auto' }}><Icon name="trophy" size={15} />{' '}{tx('studio.family.FamilyShell.49')}</span>
              </div>
            )}
            {report && <ReportNotes notes={report.notes} />}
            {todo[0] && <div style={{ fontSize: 15 }}><b>{tx('studio.family.FamilyShell.50')}</b> {todo[0].title}</div>}
            <b style={{ color: 'var(--st-vio-ink)', fontSize: 14 }}>{tx('studio.family.FamilyShell.51')}</b>
          </a>
        )}
        <MessagesCard />
        <FamilyCards playerId={child.player_id} />
        <section className="st-card">
          <h2>{tx('studio.family.FamilyShell.52')}</h2>
          {!tasks ? <Loading /> : todo.concat(answered(tasks)).length === 0 ? <Empty>{tx('studio.family.FamilyShell.53')}</Empty> : todo.concat(answered(tasks)).map((t) => (
            <FamilyTask key={t.id} t={t} onDone={() => tasksFor(child.player_id).then(setTasks).catch(() => undefined)} />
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

type Filter = 'all' | 'team' | 'solo' | 'own';
type CalItem = { type: 'team'; at: string; e: TeamItem } | { type: 'solo'; at: string; s: OpenSession } | { type: 'own'; at: string; o: PlayerEvent };

function FamilyCalendar({ sessions, team, kids, child, onChanged }: {
  sessions: OpenSession[] | null; team: TeamItem[]; kids: Child[]; child: string | null; onChanged: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [own, setOwn] = useState<PlayerEvent[]>([]);
  const [ownRev, setOwnRev] = useState(0);
  const [slot, setSlot] = useState<Date | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [view, setView] = useState<'week' | 'list'>('week');
  const [start, setStart] = useState(() => startOfWeek());
  const [fixed, setFixed] = useState<Set<string>>(new Set());
  const [rides, setRides] = useState<Map<string, { open_needs: number; my_status: string | null }>>(new Map());
  const [ridesOpen, setRidesOpen] = useState<string | null>(null);
  useEffect(() => {
    familyFixed().then((r) => setFixed(new Set(r.map((x) => x.session_id + x.player_id)))).catch(() => undefined);
    familyRides().then((r) => setRides(new Map(r.map((x) => [x.session_id, x])))).catch(() => undefined);
  }, [sessions]);
  useEffect(() => {
    let live = true;
    // the board's week, or the coming four weeks for the list
    const from = view === 'week' ? start : addDays(new Date(new Date().setHours(0, 0, 0, 0)), 0);
    familyEvents(from, addDays(from, view === 'week' ? 7 : 28)).then((r) => live && setOwn(r));
    return () => { live = false; };
  }, [start, view, ownRev, sessions]);
  const ownDone = () => { setSlot(null); setPick(null); setOwnRev((r) => r + 1); };
  if (!sessions) return <Loading />;
  const kidsOf = (id: string) => sessions.filter((x) => x.session_id === id && x.is_booked).map((x) => ({ player_id: x.player_id, first_name: x.player_name.split(' ')[0] }));
  const rideTag = (id: string) => {
    const r = rides.get(id);
    if (!r) return null;
    if (r.my_status === 'taken') return <span className="st-tag sky">{tx('studio.family.FamilyShell.54')}</span>;
    if (r.my_status === 'waiting') return <span className="st-tag amber">{tx('studio.family.FamilyShell.55')}</span>;
    return r.open_needs > 0 ? <span className="st-tag amber">{r.open_needs === 1 ? tx('studio.family.FamilyShell.56') : tx('studio.family.FamilyShell.57', { v0: r.open_needs })}</span> : null;
  };
  const picked = ridesOpen ? sessions.find((x) => x.session_id === ridesOpen) : undefined;
  const pickedTeam = pick ? team.find((e) => 't' + e.kind + e.id + e.player_id === pick) : undefined;
  const pickedOwn = pick ? own.find((o) => 'o' + o.id === pick) : undefined;
  const items: CalItem[] = [
    ...team.map((e) => ({ type: 'team' as const, at: e.starts_at, e })),
    ...sessions.filter((s) => s.is_booked).map((s) => ({ type: 'solo' as const, at: s.starts_at, s })),
    ...own.map((o) => ({ type: 'own' as const, at: o.starts_at, o })),
  ].filter((x) => filter === 'all' || x.type === filter).sort((a, b) => (a.at < b.at ? -1 : 1));
  const days = items.reduce((m, x) => {
    const k = new Date(x.at).toDateString();
    m.set(k, [...(m.get(k) ?? []), x]);
    return m;
  }, new Map<string, CalItem[]>());
  const counts = { team: team.length, solo: sessions.filter((s) => s.is_booked).length, own: own.length };
  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 820 }}>
      <GamesCard onChanged={onChanged} />
      <div className="st-seg" role="tablist" aria-label={tx('studio.family.FamilyShell.58')}>
        {([['all', tx('studio.family.FamilyShell.59')], ['team', tx('studio.family.FamilyShell.60', { v0: counts.team })], ['solo', tx('studio.family.FamilyShell.61', { v0: counts.solo })], ['own', tx('studio.family.FamilyShell.62', { v0: counts.own })]] as [Filter, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} aria-label={tx('studio.family.FamilyShell.63')}>
        <span className="st-kind team"><Icon name="shield" size={13} />{' '}{tx('studio.family.FamilyShell.64')}</span>
        <span className="st-kind solo"><Icon name="whistle" size={13} />{' '}{tx('studio.family.FamilyShell.39')}</span>
        <span className="st-kind game"><Icon name="sports" size={13} />{' '}{tx('studio.family.FamilyShell.65')}</span>
        <span className="st-kind other"><Icon name="star" size={13} />{' '}{tx('studio.family.FamilyShell.66')}</span>
        <span className="st-kind mine">{tx('studio.family.FamilyShell.67')}</span>
      </div>
      <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => setSlot(nextHour())}><Icon name="plus" size={18} />{' '}{tx('studio.family.FamilyShell.68')}</button>
      <div className="st-seg" role="tablist" aria-label={tx('studio.family.FamilyShell.69')}>
        {([['week', tx('studio.family.FamilyShell.70')], ['list', tx('studio.family.FamilyShell.71')]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      {view === 'week' ? (
        <>
        <TimeGrid start={start} onStart={(d) => { setStart(d); setRidesOpen(null); setPick(null); }} emptyText={tx('studio.family.FamilyShell.72')}
          onSlot={setSlot} allowPast
          onPick={(id) => {
            if (id.startsWith('s')) setRidesOpen(sessions.find((x) => 's' + x.session_id + x.player_id === id)?.session_id ?? null);
            else setPick(id);
          }}
          items={items.map((x) => x.type === 'team'
            ? { id: 't' + x.e.kind + x.e.id + x.e.player_id, at: x.at, end: new Date(new Date(x.at).getTime() + (x.e.minutes || 60) * 60000).toISOString(),
                title: x.e.title, kind: x.e.kind === 'match' ? 'game' as const : 'team' as const, cancelled: x.e.canceled, sub: `${x.e.first_name} · ${x.e.team_name}`, badge: x.e.absent ? tx('studio.family.FamilyShell.30') : undefined }
            : x.type === 'own'
            ? { id: 'o' + x.o.id, at: x.at, end: x.o.ends_at, title: x.o.title, kind: toneOf(x.o.kind), mine: true, sub: [x.o.first_name, venueText(x.o.venue)].filter(Boolean).join(' · ') }
            : { id: 's' + x.s.session_id + x.s.player_id, at: x.at, end: x.s.ends_at, title: x.s.title, kind: 'solo' as const,
                fixed: fixed.has(x.s.session_id + x.s.player_id), sub: `${x.s.player_name.split(' ')[0]} · ${x.s.business_name}`,
                badge: rides.get(x.s.session_id)?.my_status === 'taken' ? tx('studio.family.FamilyShell.54') : rides.get(x.s.session_id)?.my_status === 'waiting' ? tx('studio.family.FamilyShell.55') : undefined })} />
        {picked && (
          <Sheet title={`${fmtDay(picked.starts_at)} · ${fmtTime(picked.starts_at)} · ${picked.title}`} onClose={() => setRidesOpen(null)}>
            <span className="st-mut">{venueText(picked.venue)} · {picked.business_name}</span>
            <WazeButton venue={picked.venue} />
            {picked.note && <span className="st-note"><b>{tx('studio.family.FamilyShell.40')}</b> {picked.note}</span>}
            {picked.topic && <span className="st-mut st-topic"><b>{tx('studio.family.FamilyShell.41')}</b> {picked.topic}</span>}
            <b style={{ fontSize: 15 }}>{tx('studio.family.FamilyShell.73')}</b>
            <SessionRides sessionId={picked.session_id} kids={kidsOf(picked.session_id)} />
            <BookButton s={picked} onChanged={() => { setRidesOpen(null); onChanged(); }} label={tx('studio.family.FamilyShell.74')} className="st-btn line" />
          </Sheet>
        )}
        </>
      ) : items.length === 0 ? (
        <section className="st-card"><Empty>{filter === 'team' ? tx('studio.family.FamilyShell.75') : filter === 'solo' ? tx('studio.family.FamilyShell.76') : tx('studio.family.FamilyShell.77')}</Empty></section>
      ) : [...days.entries()].map(([k, list]) => (
        <section key={k} className="st-sec" style={{ display: 'grid', gap: 8 }}>
          <h2 style={{ margin: 0 }}>{sameDay(new Date(list[0].at), new Date()) ? tx('studio.family.FamilyShell.78') : fmtDay(list[0].at)}</h2>
          {list.map((x) => x.type === 'team' ? <TeamRow key={'t' + x.e.kind + x.e.id + x.e.player_id} e={x.e} onChanged={onChanged} /> : x.type === 'own' ? (
            <button key={'o' + x.o.id} type="button" className={`st-card st-ev ${toneOf(x.o.kind)} mine`} style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'start', color: 'inherit', font: 'inherit', cursor: 'pointer' }} onClick={() => setPick('o' + x.o.id)}>
              <b className="st-num" style={{ fontSize: 22, minWidth: 54 }}>{fmtTime(x.o.starts_at)}</b>
              <span style={{ flex: 1, display: 'grid', gap: 3 }}>
                <span className={`st-kind ${toneOf(x.o.kind)}`} style={{ justifySelf: 'start' }}><Icon name={({ team: 'shield', solo: 'whistle', game: 'sports', other: 'star' } as const)[toneOf(x.o.kind)]} size={13} /> {kindLabel(x.o.kind)}{' '}{tx('studio.family.FamilyShell.79')}</span>
                <b>{x.o.title}</b>
                <span className="st-mut">{[x.o.first_name, venueText(x.o.venue)].filter(Boolean).join(' · ')}</span>
              </span>
              <Icon name="edit" size={18} />
            </button>
          ) : (
            <div key={'s' + x.s.session_id + x.s.player_id} className="st-card st-ev solo" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <b className="st-num" style={{ fontSize: 22, minWidth: 54 }}>{fmtTime(x.s.starts_at)}</b>
              <span style={{ flex: 1, minWidth: 150, display: 'grid', gap: 3 }}>
                <span className="st-kind solo" style={{ justifySelf: 'start' }}><Icon name="whistle" size={13} />{' '}{tx('studio.family.FamilyShell.80')}{' '}{x.s.business_name}</span>
                <b>{x.s.title}{fixed.has(x.s.session_id + x.s.player_id) && <span className="st-tag gold" style={{ marginInlineStart: 6 }}>{tx('studio.family.FamilyShell.81')}</span>}</b>
                <span className="st-mut">{x.s.player_name.split(' ')[0]} · {venueText(x.s.venue)}</span>
                {x.s.note && <span className="st-note"><b>{tx('studio.family.FamilyShell.40')}</b> {x.s.note}</span>}
{x.s.topic && <span className="st-mut st-topic"><b>{tx('studio.family.FamilyShell.41')}</b> {x.s.topic}</span>}
              </span>
              <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                {rideTag(x.s.session_id)}
                <WazeButton compact venue={x.s.venue} />
                <button type="button" className="st-btn line" aria-expanded={ridesOpen === x.s.session_id} onClick={() => setRidesOpen(ridesOpen === x.s.session_id ? null : x.s.session_id)}><Icon name="car" size={16} />{' '}{tx('studio.family.FamilyShell.82')}</button>
                <BookButton s={x.s} onChanged={onChanged} label={tx('studio.family.FamilyShell.83')} className="st-btn line" />
              </span>
              {ridesOpen === x.s.session_id && <div style={{ flexBasis: '100%' }}><SessionRides sessionId={x.s.session_id} kids={kidsOf(x.s.session_id)} /></div>}
            </div>
          ))}
        </section>
      ))}
      {slot && (
        <Sheet title={tx('studio.family.FamilyShell.68')} onClose={() => setSlot(null)}>
          <EventForm kids={kids} child={child} at={slot} onDone={ownDone} />
        </Sheet>
      )}
      {pickedOwn && (
        <Sheet title={tx('studio.family.FamilyShell.84')} onClose={() => setPick(null)}>
          <EventForm key={pickedOwn.id} kids={kids} child={child} ev={pickedOwn} onDone={ownDone} />
        </Sheet>
      )}
      {pickedTeam && (
        <Sheet title={`${fmtDay(pickedTeam.starts_at)} · ${fmtTime(pickedTeam.starts_at)} · ${pickedTeam.title}`} onClose={() => setPick(null)}>
          <span className="st-mut">{[pickedTeam.first_name, pickedTeam.team_name, venueText(pickedTeam.venue)].filter(Boolean).join(' · ')}</span>
          <WazeButton venue={pickedTeam.venue} />
          {pickedTeam.canceled ? <span className="st-tag red" style={{ justifySelf: 'start' }}>{tx('studio.family.FamilyShell.85')}</span> : <TeamAttend e={pickedTeam} onChanged={onChanged} />}
          <small className="st-mut">{tx('studio.family.FamilyShell.86')}</small>
        </Sheet>
      )}
    </div>
  );
}

/** The next round hour, for "add" without a tapped hour. */
function nextHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return d;
}

function TeamRow({ e, onChanged }: { e: TeamItem; onChanged: () => void }) {
  return (
    <div className={`st-card st-ev ${e.kind === 'match' ? 'game' : 'team'}${e.canceled ? ' off' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <b className="st-num" style={{ fontSize: 22, minWidth: 54 }}>{fmtTime(e.starts_at)}</b>
      <span style={{ flex: 1, minWidth: 150, display: 'grid', gap: 3 }}>
        <span className={`st-kind ${e.kind === 'match' ? 'game' : 'team'}`} style={{ justifySelf: 'start' }}><Icon name={e.kind === 'match' ? 'sports' : 'shield'} size={13} /> {e.kind === 'match' ? tx('studio.family.FamilyShell.65') : tx('studio.family.FamilyShell.64')} · {e.team_name}</span>
        <b>{e.title}</b>
        <span className="st-mut">{[e.first_name, venueText(e.venue), e.drivers ? tx('studio.family.FamilyShell.87', { v0: e.drivers }) : e.needs ? tx('studio.family.FamilyShell.88', { v0: e.needs }) : ''].filter(Boolean).join(' · ')}</span>
      </span>
      {e.canceled ? <span className="st-tag red">{tx('studio.family.FamilyShell.85')}</span> : <TeamAttend e={e} onChanged={onChanged} compact />}
    </div>
  );
}

/** Coming / not coming to a team training or game. The team's coach sees it as an absence report. */
function TeamAttend({ e, onChanged, compact }: { e: TeamItem; onChanged: () => void; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = async (coming: boolean) => {
    setBusy(true);
    setError('');
    try {
      const r = await setTeamAttendance(e.player_id, e.kind, e.id, coming);
      if (r === 'range') setError(tx('studio.family.FamilyShell.89'));
      onChanged();
    } catch (x) {
      setError(friendly(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ display: 'grid', gap: 4, minWidth: compact ? 200 : undefined, flex: compact ? 'none' : undefined }}>
      <div className="st-seg" role="group" aria-label={tx('studio.family.FamilyShell.90')}>
        <button type="button" className={!e.absent ? 'yes' : ''} aria-pressed={!e.absent} disabled={busy} onClick={() => e.absent && set(true)}><Icon name="check" size={16} />{' '}{tx('studio.family.FamilyShell.28')}</button>
        <button type="button" className={e.absent ? 'no' : ''} aria-pressed={e.absent} disabled={busy} onClick={() => !e.absent && set(false)}>{busy ? tx('studio.family.FamilyShell.29') : tx('studio.family.FamilyShell.30')}</button>
      </div>
      <ErrorLine text={error} />
    </div>
  );
}

function TeamHero({ e, onChanged }: { e: TeamItem; onChanged: () => void }) {
  return (
    <section className="st-hero" style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="st-kind team" style={{ background: 'rgba(0,0,0,.3)', color: '#9fe3ff' }}><Icon name={e.kind === 'match' ? 'sports' : 'shield'} size={13} /> {e.kind === 'match' ? tx('studio.family.FamilyShell.65') : tx('studio.family.FamilyShell.64')}</span>
            <span className="st-tag sky">{whenLabel(e.starts_at)}</span>
          </div>
          <b style={{ fontSize: 19, fontWeight: 800 }}><span className="st-num" style={{ fontSize: 26 }}>{fmtTime(e.starts_at)}</span> · {e.title}</b>
          <span className="st-mut" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name="shield" size={15} />{e.team_name}{e.venue ? ` · ${venueText(e.venue)}` : ''}</span>
        </div>
        <WazeButton compact venue={e.venue} />
      </div>
      <TeamAttend e={e} onChanged={onChanged} />
      <a href="#studio/family/profile" style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#9fe3ff', fontWeight: 700, fontSize: 14 }}>
        <Icon name="car" size={16} /> {e.seated ? tx('studio.family.FamilyShell.91') : e.drivers ? tx('studio.family.FamilyShell.92', { v0: e.drivers, v1: e.free_seats }) : e.needs_ride ? tx('studio.family.FamilyShell.93') : tx('studio.family.FamilyShell.94')}
      </a>
    </section>
  );
}
