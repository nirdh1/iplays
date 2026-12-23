import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Shell, Loading, ErrorLine, Empty, Flow, type NavItem } from '../ui';
import { WorkspaceMenu, initials } from '../StudioApp';
import {
  addDays, attendance, fmtDay, fmtTime, myClubs, staffAccept, staffInviteName, staffSessions, startOfWeek, friendly,
  type Business, type Club, type StaffSession,
} from '../data';
import { TimeGrid, Sheet } from '../TimeGrid';
import { CoachBase } from './base';
import { LiveCheckin, TrainingReport } from './Live';
import { RunLoader, SessionNote } from './CoachShell';
import { SessionPlan } from './Plans';
import { venueText, WazeButton } from '../venue';
import { tx } from '../../i18n';

const nav: NavItem[] = [{ id: 'calendar', label: tx('studio.coach.ClubShell.0'), icon: 'calendar' }];

/**
 * A club where the coach is on the staff (#studio/club/<id>/...). Only the sessions the club
 * assigned to this coach, the players booked to them, and what running them needs: attendance,
 * the note to participants, a club plan, training mode and the report. No prices, no payments.
 */
export function ClubShell({ clubId, tab, param }: { clubId: string; tab: string; param: string }) {
  const { profile } = useAuth();
  const [clubs, setClubs] = useState<Club[] | null>(null);
  const [menu, setMenu] = useState(false);
  useEffect(() => { myClubs().then(setClubs); }, []);
  const base = `studio/club/${clubId}`;
  if (!clubs) return <Flow><Loading /></Flow>;
  const club = clubs.find((c) => c.id === clubId);
  if (!club)
    return (
      <Flow back="#studio/coach" label={tx('studio.coach.ClubShell.1')}>
        <h1>{tx('studio.coach.ClubShell.2')}</h1>
        <p className="st-mut">{tx('studio.coach.ClubShell.3')}</p>
      </Flow>
    );
  // the screens shared with the coach's own business take a Business; a club has no prices here
  const business: Business = { id: club.id, name: club.name, sport: club.sport };
  let page;
  if (tab === 'live' && param) page = <LiveCheckin business={business} sessionId={param} />;
  else if (tab === 'report' && param) page = <TrainingReport business={business} sessionId={param} />;
  else if (tab === 'run' && param) page = <RunLoader business={business} sessionId={param} />;
  else
    page = (
      <Shell title={tx('studio.coach.ClubShell.4')} subtitle={club.name} avatar={initials(profile?.full_name)} onAvatar={() => setMenu(true)} nav={nav} active="calendar" base={base}>
        <ClubCalendar club={club} />
        {menu && <WorkspaceMenu current="club" clubId={club.id} onClose={() => setMenu(false)} />}
      </Shell>
    );
  return <CoachBase.Provider value={base}>{page}</CoachBase.Provider>;
}

function ClubCalendar({ club }: { club: Club }) {
  const [start, setStart] = useState(() => startOfWeek());
  const [rows, setRows] = useState<StaffSession[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    let live = true;
    staffSessions(club.id, start, addDays(start, 7)).then((r) => live && setRows(r)).catch((e) => live && setError(friendly(e)));
    return () => { live = false; };
  }, [club.id, start, rev]);
  if (error) return <ErrorLine text={error} />;
  if (!rows) return <Loading />;
  const picked = rows.find((s) => s.id === open);
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <span className="st-mut">{tx('studio.coach.ClubShell.5')}</span>
      <TimeGrid start={start} onStart={(d) => { setStart(d); setOpen(null); }} onPick={setOpen} emptyText={tx('studio.coach.ClubShell.6')}
        items={rows.map((s) => ({ id: s.id, at: s.starts_at, end: s.ends_at, title: s.title, kind: 'solo' as const, cancelled: s.status === 'cancelled', fixed: !!s.series_id, sub: `${s.booked}/${s.capacity} · ${venueText(s.venue)}` }))} />
      {picked && (
        <Sheet title={`${fmtDay(picked.starts_at)} · ${fmtTime(picked.starts_at)} · ${picked.title}`} onClose={() => setOpen(null)}>
          <ClubSessionPanel club={club} s={picked} onChanged={reload} />
        </Sheet>
      )}
    </div>
  );
}

function ClubSessionPanel({ club, s, onChanged }: { club: Club; s: StaffSession; onChanged: () => void }) {
  const [rows, setRows] = useState<{ player_id: string; player_name: string }[] | null>(null);
  useEffect(() => { attendance(s.id).then(setRows).catch(() => setRows([])); }, [s.id]);
  const started = new Date(s.starts_at) <= new Date();
  if (s.status === 'cancelled') return <span className="st-tag red" style={{ justifySelf: 'start' }}>{tx('studio.coach.ClubShell.7')}</span>;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <span className="st-mut"><Icon name="pin" size={14} /> {venueText(s.venue)}</span>
      <WazeButton venue={s.venue} />
      {!rows ? <Loading /> : rows.length ? <span>{rows.map((r) => r.player_name.split(' ')[0]).join(', ')}</span> : <Empty>{tx('studio.coach.ClubShell.8')}</Empty>}
      <SessionNote session={s} onSaved={onChanged} />
      <SessionPlan businessId={club.id} s={s} />
      <div className="st-actions">
        <a className="st-btn" href={`#studio/club/${club.id}/live/${s.id}`}>{tx('studio.coach.ClubShell.9')}</a>
        {started && <a className="st-btn ghost" href={`#studio/club/${club.id}/report/${s.id}`}>{tx('studio.coach.ClubShell.10')}</a>}
      </div>
      <small className="st-mut">{tx('studio.coach.ClubShell.11')}</small>
    </div>
  );
}

/** #studio/staff/<token>: a coach joins a club's staff. */
export function StaffJoin({ token }: { token: string }) {
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { staffInviteName(token).then(setName).catch(() => setName(null)); }, [token]);
  if (name === undefined) return <Flow><Loading /></Flow>;
  if (!name)
    return (
      <Flow back="#studio" label={tx('studio.coach.ClubShell.12')}>
        <h1>{tx('studio.coach.ClubShell.13')}</h1>
        <p className="st-mut">{tx('studio.coach.ClubShell.14')}</p>
      </Flow>
    );
  return (
    <Flow back="#studio" label={tx('studio.coach.ClubShell.12')}>
      <h1>{tx('studio.coach.ClubShell.15')}{' '}{name}</h1>
      <p className="st-mut" style={{ fontSize: 16 }}>
        {tx('studio.coach.ClubShell.16')}
      </p>
      <button type="button" className="st-btn big" disabled={busy} onClick={async () => {
        setBusy(true);
        setError('');
        try {
          const id = await staffAccept(token);
          window.location.hash = `studio/club/${id}/calendar`;
        } catch (e) {
          setError(friendly(e));
          setBusy(false);
        }
      }}>{busy ? tx('studio.coach.ClubShell.17') : tx('studio.coach.ClubShell.12')}</button>
      <ErrorLine text={error} />
    </Flow>
  );
}
