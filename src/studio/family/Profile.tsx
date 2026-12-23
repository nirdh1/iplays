import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import { HealthCard } from './Health';
import {
  childProfile, fmtDay, fmtTime, footLabel, friendly, playerAlbums, positionsFor, setPlayerProfile,
  type Child, type ChildProfile, type Foot, type PlayerAlbum, type TeamEvent,
} from '../data';
import { findPlayers, findTeams, foundBirthLabel, requestJoinWithChild, teamYearLabel, type FoundPlayer, type FoundTeam } from '../../lib/joinApi';
import {
  directionLabel, getEventRides, joinRide, leaveRide, offerRide, rideError, setRideNeed, summaryLabel,
  type EventRides, type RideDirection,
} from '../../lib/rideApi';
import { providerLabel } from '../../lib/galleryApi';
import { venueText } from '../venue';
import { tx } from '../../i18n';
import { positionLabel } from '../../i18n/positions';

/** The player's profile: strong foot, position, number, team, rides with teammates, training photos. */
export function PlayerProfile({ child, onChanged }: { child: Child; onChanged: () => void }) {
  const [p, setP] = useState<ChildProfile | null>(null);
  const [albums, setAlbums] = useState<PlayerAlbum[] | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    childProfile(child.player_id).then(setP).catch(() => setError(tx('studio.family.Profile.0')));
    playerAlbums(child.player_id).then(setAlbums).catch(() => setAlbums([]));
  }, [child.player_id, rev]);
  const who = child.is_self ? tx('studio.family.Profile.1') : tx('studio.family.Profile.2', { v0: child.first_name });

  if (error) return <ErrorLine text={error} />;
  if (!p) return <Loading />;
  const sport = p.teams[0]?.sport ?? 'football';
  const memberTeams = p.teams.filter((t) => t.member);

  return (
    <div className="st-cols">
      <div>
        <ProfileForm child={child} foot={p.strong_foot} sport={sport} onSaved={() => { onChanged(); reload(); }} />
        <HealthCard child={child} />
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.family.Profile.3')}{' '}{who}</h2>
          {p.teams.length === 0 && p.pending.length === 0 && (
            <span className="st-mut">{tx('studio.family.Profile.4')}{' '}{child.is_self ? tx('studio.family.Profile.5') : tx('studio.family.Profile.6', { v0: child.first_name })}{tx('studio.family.Profile.7')}</span>
          )}
          {p.teams.map((t) => (
            <div key={t.team_id} className="st-row">
              <span style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--st-vio-soft)', color: 'var(--st-vio)', flex: 'none' }}><Icon name="shield" size={20} /></span>
              <span className="grow" style={{ display: 'grid' }}>
                <b>{t.name}</b>
                <span className="st-mut">{[t.club, t.age_group].filter(Boolean).join(' · ') || ' '}</span>
              </span>
              {t.member ? <span className="st-tag sky">{tx('studio.family.Profile.8')}</span> : <span className="st-tag muted">{tx('studio.family.Profile.9')}</span>}
            </div>
          ))}
          {p.pending.map((r) => (
            <div key={r.id} className="st-row">
              <span className="grow"><b>{r.name}</b><br /><span className="st-mut">{tx('studio.family.Profile.10')}</span></span>
              <span className="st-tag gold">{tx('studio.family.Profile.11')}</span>
            </div>
          ))}
          <JoinTeam child={child} sport={p.teams.length ? sport : null} onJoined={reload} />
        </section>
      </div>
      <div>
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="car" size={20} />
            <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.family.Profile.12')}</h2>
          </div>
          {memberTeams.length === 0 ? (
            <span className="st-mut">{tx('studio.family.Profile.13')}</span>
          ) : p.events.length === 0 ? (
            <span className="st-mut">{tx('studio.family.Profile.14')}</span>
          ) : p.events.map((e) => <RideRow key={e.kind + e.id} e={e} child={child} onChanged={reload} />)}
          <small className="st-mut">{tx('studio.family.Profile.15')}</small>
        </section>
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="photo" size={20} />
            <h2 style={{ margin: 0 }}>{tx('studio.family.Profile.16')}</h2>
          </div>
          {!albums ? <Loading /> : albums.length === 0 ? <span className="st-mut">{tx('studio.family.Profile.17')}</span> : albums.map((a) => (
            <a key={a.id} className="st-row" href={a.url} target="_blank" rel="noopener noreferrer">
              <span className="grow" style={{ display: 'grid' }}>
                <b>{a.title || a.session_title}</b>
                <span className="st-mut">{fmtDay(a.starts_at)} · {providerLabel(a.provider)}</span>
              </span>
              <Icon name="external" size={16} />
            </a>
          ))}
        </section>
      </div>
    </div>
  );
}

function ProfileForm({ child, foot, sport, onSaved }: { child: Child; foot: Foot | null; sport: string; onSaved: () => void }) {
  const [pos, setPos] = useState(child.position);
  const [f, setF] = useState<Foot | null>(foot);
  const [num, setNum] = useState(child.shirt_number?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const list = positionsFor(sport);
  const hasTeam = child.team_names.length > 0;
  const showFoot = sport === 'football';
  return (
    <form className="st-card st-form" style={{ display: 'grid', gap: 12 }} onSubmit={async (e) => {
      e.preventDefault();
      const n = num.trim() === '' ? null : Number(num);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 99)) {
        setError(tx('studio.family.Profile.18'));
        return;
      }
      setBusy(true);
      setError('');
      setMsg('');
      try {
        await setPlayerProfile(child.player_id, n, pos.trim(), f);
        setMsg(tx('studio.family.Profile.19'));
        onSaved();
      } catch (x) {
        setError(friendly(x));
      } finally {
        setBusy(false);
      }
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="st-num" style={{ fontSize: 44, lineHeight: 1, color: 'var(--st-vio)', minWidth: 52, textAlign: 'center' }}>{num || '·'}</span>
        <span style={{ display: 'grid' }}>
          <b style={{ fontSize: 18 }}>{child.is_self ? tx('studio.family.Profile.20') : `${child.first_name} ${child.last_name}`}</b>
          <span className="st-mut">{[positionLabel(pos), f && showFoot ? tx('studio.family.Profile.21', { v0: footLabel[f] }) : '', child.team_names[0]].filter(Boolean).join(' · ') || tx('studio.family.Profile.22')}</span>
        </span>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 6 }}>
        <legend className="st-k" style={{ marginBottom: 6 }}>{tx('studio.family.Profile.23')}</legend>
        {list.length ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {list.map((x) => (
              <button key={x} type="button" className={pos === x ? 'st-toggle on' : 'st-toggle'} aria-pressed={pos === x} onClick={() => setPos(pos === x ? '' : x)}>{positionLabel(x)}</button>
            ))}
          </div>
        ) : <input aria-label={tx('studio.family.Profile.24')} maxLength={30} value={pos} onChange={(e) => setPos(e.target.value)} />}
      </fieldset>
      {showFoot && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="st-k" style={{ marginBottom: 6 }}>{tx('studio.family.Profile.25')}</legend>
          <div className="st-seg">
            {(['right', 'left', 'both'] as Foot[]).map((x) => (
              <button key={x} type="button" className={f === x ? 'on' : ''} aria-pressed={f === x} onClick={() => setF(f === x ? null : x)}>{footLabel[x]}</button>
            ))}
          </div>
        </fieldset>
      )}
      <label>{tx('studio.family.Profile.26')}<input inputMode="numeric" maxLength={2} disabled={hasTeam} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} /></label>
      {hasTeam && <small className="st-mut">{tx('studio.family.Profile.27')}</small>}
      <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.Profile.28') : tx('studio.family.Profile.29')}</button>
      {msg && <span className="st-tag sky" role="status" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </form>
  );
}

type Mode = 'player' | 'team';

function JoinTeam({ child, sport, onJoined }: { child: Child; sport: string | null; onJoined: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>('player');
  const [q, setQ] = useState('');
  const [teams, setTeams] = useState<FoundTeam[] | null>(null);
  const [players, setPlayers] = useState<FoundPlayer[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setTeams(null);
    setPlayers(null);
    if (!open || q.trim().length < 2) return;
    const t = setTimeout(() => {
      setError('');
      if (mode === 'team') findTeams(q.trim(), child.birth_year, sport).then(setTeams).catch(() => setError(tx('studio.family.Profile.30')));
      else findPlayers(q.trim(), child.birth_year).then(setPlayers).catch(() => setError(tx('studio.family.Profile.30')));
    }, 300);
    return () => clearTimeout(t);
  }, [q, open, mode, child.birth_year, sport]);
  const join = async (teamId: string) => {
    setBusy(teamId);
    setError('');
    try {
      await requestJoinWithChild(teamId, child.player_id, '');
      setOpen(false);
      setQ('');
      onJoined();
    } catch (e) {
      const m = (e as { message?: string })?.message ?? '';
      setError(m.includes('already linked') ? tx('studio.family.Profile.31') : /duplicate|pending/.test(m) ? tx('studio.family.Profile.32') : friendly(e));
    } finally {
      setBusy(null);
    }
  };
  const joinBtn = (teamId: string, label = tx('studio.family.Profile.33')) => (
    <button type="button" className="st-btn" style={{ minHeight: 40 }} disabled={!!busy} onClick={() => join(teamId)}>{busy === teamId ? tx('studio.family.Profile.34') : label}</button>
  );
  if (!open) return (
    <button type="button" className="st-btn ghost" onClick={() => { setOpen(true); setMode('player'); setQ(`${child.first_name} ${child.last_name}`.trim()); }}>
      <Icon name="search" size={18} />{' '}{tx('studio.family.Profile.35')}
    </button>
  );
  return (
    <div className="st-form" style={{ display: 'grid', gap: 8 }}>
      <div className="st-seg" role="tablist" aria-label={tx('studio.family.Profile.36')}>
        <button type="button" role="tab" aria-selected={mode === 'player'} className={mode === 'player' ? 'on' : ''}
          onClick={() => { setMode('player'); setQ(`${child.first_name} ${child.last_name}`.trim()); }}>{tx('studio.family.Profile.37')}</button>
        <button type="button" role="tab" aria-selected={mode === 'team'} className={mode === 'team' ? 'on' : ''}
          onClick={() => { setMode('team'); setQ(''); }}>{tx('studio.family.Profile.38')}</button>
      </div>
      <label>{mode === 'player' ? tx('studio.family.Profile.39') : tx('studio.family.Profile.40')}
        <input autoFocus value={q} placeholder={mode === 'player' ? tx('studio.family.Profile.41') : tx('studio.family.Profile.42')} onChange={(e) => setQ(e.target.value)} />
      </label>
      {child.birth_year && <small className="st-mut">{tx('studio.family.Profile.43')}{' '}{child.birth_year}.</small>}
      <ErrorLine text={error} />
      {mode === 'player' && players && (players.length === 0 ? <Empty>{tx('studio.family.Profile.44')}</Empty> : players.slice(0, 8).map((x) => (
        <div key={x.player_id + x.team_id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{x.first_name} {x.last_name}</b>
            <span className="st-mut">{[x.team_name, x.club_name, foundBirthLabel(x)].filter(Boolean).join(' · ') || ' '}</span>
          </span>
          {joinBtn(x.team_id, tx('studio.family.Profile.45'))}
        </div>
      )))}
      {mode === 'team' && teams && (teams.length === 0 ? <Empty>{tx('studio.family.Profile.46')}</Empty> : teams.slice(0, 8).map((t) => (
        <div key={t.team_id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{t.name}</b>
            <span className="st-mut">{[t.club_name, t.city, teamYearLabel(t)].filter(Boolean).join(' · ') || ' '}</span>
          </span>
          {joinBtn(t.team_id)}
        </div>
      )))}
      <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>{tx('studio.family.Profile.47')}</button>
    </div>
  );
}

function RideRow({ e, child, onChanged }: { e: TeamEvent; child: Child; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const sum = summaryLabel(e);
  return (
    <div style={{ borderTop: '1px solid var(--st-line)', paddingTop: 8 }}>
      <button type="button" className="st-row" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'start', color: 'inherit' }}>
        <span style={{ display: 'grid', justifyItems: 'center', minWidth: 52 }}>
          <b className="st-num" style={{ fontSize: 20 }}>{fmtTime(e.starts_at)}</b>
          <span className="st-k" style={{ fontSize: 11 }}>{fmtDay(e.starts_at)}</span>
        </span>
        <span className="grow" style={{ display: 'grid' }}>
          <b>{e.title}</b>
          <span className="st-mut">{sum ?? tx('studio.family.Profile.48')}</span>
        </span>
        {e.seated ? <span className="st-tag sky">{tx('studio.family.Profile.49')}</span> : e.needs_ride ? <span className="st-tag gold">{tx('studio.family.Profile.50')}</span> : e.kind === 'match' ? <span className="st-tag">{tx('studio.family.Profile.51')}</span> : null}
      </button>
      {open && <RidePanel e={e} child={child} onChanged={onChanged} />}
    </div>
  );
}

function RidePanel({ e, child, onChanged }: { e: TeamEvent; child: Child; onChanged: () => void }) {
  const [data, setData] = useState<EventRides | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState(false);
  const [seats, setSeats] = useState(2);
  const [dir, setDir] = useState<RideDirection>('both');
  const [meet, setMeet] = useState('');
  const load = useCallback(() => {
    getEventRides(e.kind, e.id).then(setData).catch((x) => setError(rideError(x) ?? friendly(x)));
  }, [e.kind, e.id]);
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      load();
      onChanged();
    } catch (x) {
      setError(rideError(x) ?? friendly(x));
    } finally {
      setBusy(false);
    }
  };
  if (!data) return error ? <ErrorLine text={error} /> : <Loading />;
  const mine = data.rides.find((r) => r.passengers.some((p) => p.player_id === child.player_id));
  const need = data.needs.find((n) => n.player_id === child.player_id);
  const name = child.is_self ? tx('studio.family.Profile.52') : child.first_name;
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 14, padding: 12, margin: '6px 0', display: 'grid', gap: 10 }}>
      <ErrorLine text={error} />
      {e.venue && <span className="st-mut"><Icon name="pin" size={14} /> {venueText(e.venue)}</span>}
      {data.rides.length === 0 && <span className="st-mut">{tx('studio.family.Profile.53')}</span>}
      {data.rides.map((r) => {
        const free = r.seats - r.passengers.length;
        const seated = r.passengers.some((p) => p.player_id === child.player_id);
        return (
          <div key={r.id} className="st-row" style={{ alignItems: 'flex-start' }}>
            <Icon name="car" size={20} />
            <span className="grow" style={{ display: 'grid', gap: 2 }}>
              <b>{r.driver_name} · {directionLabel[r.direction]}</b>
              <span className="st-mut">{[r.leaves_at ? tx('studio.family.Profile.54', { v0: r.leaves_at }) : '', r.meet_point].filter(Boolean).join(' · ') || ' '}</span>
              <span className="st-mut">{r.passengers.length ? r.passengers.map((p) => p.first_name).join(', ') : tx('studio.family.Profile.55')} · {free > 0 ? tx('studio.family.Profile.56', { v0: free }) : tx('studio.family.Profile.57')}</span>
            </span>
            {seated ? (
              <button type="button" className="st-btn plain" disabled={busy} onClick={() => act(() => leaveRide(r.id, child.player_id))}>{tx('studio.family.Profile.58')}</button>
            ) : !mine && free > 0 ? (
              <button type="button" className="st-btn" style={{ minHeight: 40 }} disabled={busy} onClick={() => act(() => joinRide(r.id, child.player_id))}>{tx('studio.family.Profile.59')}</button>
            ) : null}
          </div>
        );
      })}
      {!mine && (
        <button type="button" className={need ? 'st-btn ghost' : 'st-btn line'} disabled={busy}
          onClick={() => act(() => setRideNeed(e.kind, e.id, child.player_id, need ? null : 'both'))}>
          {need ? tx('studio.family.Profile.60') : tx('studio.family.Profile.61', { v0: name })}
        </button>
      )}
      {data.needs.filter((n) => n.player_id !== child.player_id).length > 0 && (
        <span className="st-mut">{tx('studio.family.Profile.62')}{' '}{data.needs.filter((n) => n.player_id !== child.player_id).map((n) => n.first_name).join(', ')}</span>
      )}
      {!offer ? (
        <button type="button" className="st-btn plain" onClick={() => setOffer(true)}><Icon name="plus" size={16} />{' '}{tx('studio.family.Profile.63')}</button>
      ) : (
        <div className="st-form" style={{ display: 'grid', gap: 8 }}>
          <div className="st-seg">
            {(['to', 'from', 'both'] as RideDirection[]).map((d) => (
              <button key={d} type="button" className={dir === d ? 'on' : ''} onClick={() => setDir(d)}>{directionLabel[d]}</button>
            ))}
          </div>
          <div className="st-stepper" aria-label={tx('studio.family.Profile.64')}>
            <button type="button" onClick={() => setSeats((s) => Math.max(1, s - 1))} aria-label={tx('studio.family.Profile.65')}>−</button>
            <input readOnly aria-label={tx('studio.family.Profile.64')} value={seats} />
            <button type="button" onClick={() => setSeats((s) => Math.min(8, s + 1))} aria-label={tx('studio.family.Profile.66')}>+</button>
          </div>
          <label>{tx('studio.family.Profile.67')}<input maxLength={80} value={meet} onChange={(x) => setMeet(x.target.value)} /></label>
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={busy} onClick={() => act(async () => {
              await offerRide(e.kind, e.id, { direction: dir, seats, leavesAt: null, meetPoint: meet.trim(), note: '' });
              setOffer(false);
            })}>{tx('studio.family.Profile.68')}</button>
            <button type="button" className="st-btn plain" onClick={() => setOffer(false)}>{tx('studio.family.Profile.58')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
