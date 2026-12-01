import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import { TEAM_IN_STUDIO } from '../access';
import {
  childProfile, ifaTeamIds, fmtDay, fmtTime, footLabel, friendly, playerAlbums, positionsFor, setPlayerProfile,
  type Child, type ChildProfile, type Foot, type PlayerAlbum, type TeamEvent,
} from '../data';
import { findPlayers, findTeams, foundBirthLabel, requestJoinWithChild, teamYearLabel, type FoundPlayer, type FoundTeam } from '../../lib/joinApi';
import { ifaTeamGamesUrl } from '../../lib/leagueApi';
import {
  directionLabel, getEventRides, joinRide, leaveRide, offerRide, rideError, setRideNeed, summaryLabel,
  type EventRides, type RideDirection,
} from '../../lib/rideApi';
import { providerLabel } from '../../lib/galleryApi';

/** The player's profile: strong foot, position, number, team, rides with teammates, training photos. */
export function PlayerProfile({ child, onChanged }: { child: Child; onChanged: () => void }) {
  const [p, setP] = useState<ChildProfile | null>(null);
  const [albums, setAlbums] = useState<PlayerAlbum[] | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  const reload = useCallback(() => setRev((r) => r + 1), []);
  useEffect(() => {
    childProfile(child.player_id).then(setP).catch(() => setError('טעינת הפרופיל נכשלה'));
    playerAlbums(child.player_id).then(setAlbums).catch(() => setAlbums([]));
  }, [child.player_id, rev]);
  const who = child.is_self ? 'שלי' : `של ${child.first_name}`;

  if (error) return <ErrorLine text={error} />;
  if (!p) return <Loading />;
  const sport = p.teams[0]?.sport ?? 'football';
  const memberTeams = p.teams.filter((t) => t.member);

  return (
    <div className="st-cols">
      <div>
        <ProfileForm child={child} foot={p.strong_foot} sport={sport} onSaved={() => { onChanged(); reload(); }} />
        {TEAM_IN_STUDIO && (
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0 }}>הקבוצה {who}</h2>
          {p.teams.length === 0 && p.pending.length === 0 && (
            <span className="st-mut">בחרו את הקבוצה שבה {child.is_self ? 'אתה משחק' : `${child.first_name} משחק`}. ככה תראו את האימונים והמשחקים של הקבוצה ותוכלו לתאם טרמפים עם ההורים של חברי הקבוצה.</span>
          )}
          {p.teams.map((t) => (
            <div key={t.team_id} className="st-row">
              <span style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--st-vio-soft)', color: 'var(--st-vio)', flex: 'none' }}><Icon name="shield" size={20} /></span>
              <span className="grow" style={{ display: 'grid' }}>
                <b>{t.name}</b>
                <span className="st-mut">{[t.club, t.age_group].filter(Boolean).join(' · ') || ' '}</span>
              </span>
              {t.member ? <span className="st-tag sky">מחובר</span> : <span className="st-tag muted">לא מחובר</span>}
            </div>
          ))}
          {p.teams.map((t) => <IfaLinks key={'ifa' + t.team_id} teamId={t.team_id} name={p.teams.length > 1 ? t.name : ''} />)}
          {p.pending.map((r) => (
            <div key={r.id} className="st-row">
              <span className="grow"><b>{r.name}</b><br /><span className="st-mut">נשלחה בקשת הצטרפות</span></span>
              <span className="st-tag gold">ממתין לאישור</span>
            </div>
          ))}
          <JoinTeam child={child} sport={p.teams.length ? sport : null} onJoined={reload} />
        </section>
        )}
      </div>
      <div>
        {TEAM_IN_STUDIO && (
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="car" size={20} />
            <h2 style={{ margin: 0, flex: 1 }}>טרמפים עם חברי הקבוצה</h2>
          </div>
          {memberTeams.length === 0 ? (
            <span className="st-mut">אחרי שתצטרפו לקבוצה תראו כאן מי נוסע לאימונים ולמשחקים, ותוכלו לבקש מקום או להציע מקום ברכב.</span>
          ) : p.events.length === 0 ? (
            <span className="st-mut">אין אימונים או משחקים של הקבוצה בשלושת השבועות הקרובים.</span>
          ) : p.events.map((e) => <RideRow key={e.kind + e.id} e={e} child={child} onChanged={reload} />)}
          <small className="st-mut">רק חברי הקבוצה רואים את הטרמפים. ילדים מופיעים בשם פרטי בלבד.</small>
        </section>
        )}
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="photo" size={20} />
            <h2 style={{ margin: 0 }}>תמונות מהאימונים</h2>
          </div>
          {!albums ? <Loading /> : albums.length === 0 ? <span className="st-mut">כשהמאמן יעלה אלבום מאימון, הוא יופיע כאן.</span> : albums.map((a) => (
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
        setError('מספר חולצה בין 0 ל-99');
        return;
      }
      setBusy(true);
      setError('');
      setMsg('');
      try {
        await setPlayerProfile(child.player_id, n, pos.trim(), f);
        setMsg('נשמר');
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
          <b style={{ fontSize: 18 }}>{child.is_self ? 'הפרופיל שלי' : `${child.first_name} ${child.last_name}`}</b>
          <span className="st-mut">{[pos, f && showFoot ? `רגל ${footLabel[f]}` : '', child.team_names[0]].filter(Boolean).join(' · ') || 'עמדה, רגל חזקה ומספר'}</span>
        </span>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 6 }}>
        <legend className="st-k" style={{ marginBottom: 6 }}>תפקיד בקבוצה</legend>
        {list.length ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {list.map((x) => (
              <button key={x} type="button" className={pos === x ? 'st-toggle on' : 'st-toggle'} aria-pressed={pos === x} onClick={() => setPos(pos === x ? '' : x)}>{x}</button>
            ))}
          </div>
        ) : <input aria-label="תפקיד" maxLength={30} value={pos} onChange={(e) => setPos(e.target.value)} />}
      </fieldset>
      {showFoot && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="st-k" style={{ marginBottom: 6 }}>רגל חזקה</legend>
          <div className="st-seg">
            {(['right', 'left', 'both'] as Foot[]).map((x) => (
              <button key={x} type="button" className={f === x ? 'on' : ''} aria-pressed={f === x} onClick={() => setF(f === x ? null : x)}>{footLabel[x]}</button>
            ))}
          </div>
        </fieldset>
      )}
      <label>מספר חולצה<input inputMode="numeric" maxLength={2} disabled={hasTeam} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ''))} /></label>
      {hasTeam && <small className="st-mut">מספר החולצה מגיע מהקבוצה.</small>}
      <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
      {msg && <span className="st-tag sky" role="status" style={{ justifySelf: 'start' }}>{msg}</span>}
      <ErrorLine text={error} />
    </form>
  );
}

/** Links to the team's own pages on football.org.il. Nothing is fetched from the IFA site. */
function IfaLinks({ teamId, name }: { teamId: string; name: string }) {
  const [ids, setIds] = useState<{ team: number; season: number } | null>(null);
  useEffect(() => {
    let live = true;
    ifaTeamIds(teamId).then((x) => live && setIds(x)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [teamId]);
  if (!ids) return null;
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <a className="st-btn line" style={{ minHeight: 40, flex: 1 }} href={`https://www.football.org.il/team-details/?team_id=${ids.team}&season_id=${ids.season}`} target="_blank" rel="noopener noreferrer">
        <Icon name="external" size={16} /> {name ? `${name} · ` : ''}דף הקבוצה בהתאחדות
      </a>
      <a className="st-btn line" style={{ minHeight: 40, flex: 1 }} href={ifaTeamGamesUrl(ids.team, ids.season)} target="_blank" rel="noopener noreferrer">
        <Icon name="ball" size={16} /> משחקים ותוצאות
      </a>
    </div>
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
      if (mode === 'team') findTeams(q.trim(), child.birth_year, sport).then(setTeams).catch(() => setError('החיפוש נכשל'));
      else findPlayers(q.trim(), child.birth_year).then(setPlayers).catch(() => setError('החיפוש נכשל'));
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
      setError(m.includes('already linked') ? 'כבר בקבוצה הזו' : /duplicate|pending/.test(m) ? 'כבר נשלחה בקשה לקבוצה הזו' : friendly(e));
    } finally {
      setBusy(null);
    }
  };
  const joinBtn = (teamId: string, label = 'הצטרפות') => (
    <button type="button" className="st-btn" style={{ minHeight: 40 }} disabled={!!busy} onClick={() => join(teamId)}>{busy === teamId ? 'שולח…' : label}</button>
  );
  if (!open) return (
    <button type="button" className="st-btn ghost" onClick={() => { setOpen(true); setMode('player'); setQ(`${child.first_name} ${child.last_name}`.trim()); }}>
      <Icon name="search" size={18} /> חיפוש בסגלי ההתאחדות
    </button>
  );
  return (
    <div className="st-form" style={{ display: 'grid', gap: 8 }}>
      <div className="st-seg" role="tablist" aria-label="סוג חיפוש">
        <button type="button" role="tab" aria-selected={mode === 'player'} className={mode === 'player' ? 'on' : ''}
          onClick={() => { setMode('player'); setQ(`${child.first_name} ${child.last_name}`.trim()); }}>לפי שם השחקן</button>
        <button type="button" role="tab" aria-selected={mode === 'team'} className={mode === 'team' ? 'on' : ''}
          onClick={() => { setMode('team'); setQ(''); }}>לפי שם הקבוצה</button>
      </div>
      <label>{mode === 'player' ? 'שם השחקן כפי שמופיע בהתאחדות' : 'שם הקבוצה או המועדון'}
        <input autoFocus value={q} placeholder={mode === 'player' ? 'שם פרטי ושם משפחה' : 'למשל: הפועל רמת גן'} onChange={(e) => setQ(e.target.value)} />
      </label>
      {child.birth_year && <small className="st-mut">מחפש בשנתון {child.birth_year}. הסגלים יובאו מאתר ההתאחדות.</small>}
      <ErrorLine text={error} />
      {mode === 'player' && players && (players.length === 0 ? <Empty>לא מצאנו שחקן בשם הזה. נסו לכתוב את השם אחרת, או לחפש לפי שם הקבוצה.</Empty> : players.slice(0, 8).map((x) => (
        <div key={x.player_id + x.team_id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{x.first_name} {x.last_name}{x.from_ifa && <span className="st-tag" style={{ marginInlineStart: 6 }}>התאחדות</span>}</b>
            <span className="st-mut">{[x.team_name, x.club_name, foundBirthLabel(x)].filter(Boolean).join(' · ') || ' '}</span>
          </span>
          {joinBtn(x.team_id, 'זה אני/הילד שלי')}
        </div>
      )))}
      {mode === 'team' && teams && (teams.length === 0 ? <Empty>לא נמצאה קבוצה. נסו שם אחר או שם המועדון.</Empty> : teams.slice(0, 8).map((t) => (
        <div key={t.team_id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{t.name}</b>
            <span className="st-mut">{[t.club_name, t.city, teamYearLabel(t)].filter(Boolean).join(' · ') || ' '}</span>
          </span>
          {joinBtn(t.team_id)}
        </div>
      )))}
      <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>סגירה</button>
    </div>
  );
}

function RideRow({ e, child, onChanged }: { e: TeamEvent; child: Child; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const sum = summaryLabel(e);
  return (
    <div style={{ borderTop: '1px solid var(--st-line)', paddingTop: 8 }}>
      <button type="button" className="st-row" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', textAlign: 'right', color: 'inherit' }}>
        <span style={{ display: 'grid', justifyItems: 'center', minWidth: 52 }}>
          <b className="st-num" style={{ fontSize: 20 }}>{fmtTime(e.starts_at)}</b>
          <span className="st-k" style={{ fontSize: 11 }}>{fmtDay(e.starts_at)}</span>
        </span>
        <span className="grow" style={{ display: 'grid' }}>
          <b>{e.title}</b>
          <span className="st-mut">{sum ?? 'עוד אין טרמפים'}</span>
        </span>
        {e.seated ? <span className="st-tag sky">בטרמפ</span> : e.needs_ride ? <span className="st-tag gold">מחפש</span> : e.kind === 'match' ? <span className="st-tag">משחק</span> : null}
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
  const name = child.is_self ? 'אותי' : child.first_name;
  return (
    <div style={{ background: 'var(--st-bg)', borderRadius: 14, padding: 12, margin: '6px 0', display: 'grid', gap: 10 }}>
      <ErrorLine text={error} />
      {e.venue && <span className="st-mut"><Icon name="pin" size={14} /> {e.venue}</span>}
      {data.rides.length === 0 && <span className="st-mut">עוד אף אחד לא הציע טרמפ.</span>}
      {data.rides.map((r) => {
        const free = r.seats - r.passengers.length;
        const seated = r.passengers.some((p) => p.player_id === child.player_id);
        return (
          <div key={r.id} className="st-row" style={{ alignItems: 'flex-start' }}>
            <Icon name="car" size={20} />
            <span className="grow" style={{ display: 'grid', gap: 2 }}>
              <b>{r.driver_name} · {directionLabel[r.direction]}</b>
              <span className="st-mut">{[r.leaves_at ? `יציאה ${r.leaves_at}` : '', r.meet_point].filter(Boolean).join(' · ') || ' '}</span>
              <span className="st-mut">{r.passengers.length ? r.passengers.map((p) => p.first_name).join(', ') : 'אין נוסעים עדיין'} · {free > 0 ? `${free} מקומות פנויים` : 'מלא'}</span>
            </span>
            {seated ? (
              <button type="button" className="st-btn plain" disabled={busy} onClick={() => act(() => leaveRide(r.id, child.player_id))}>ביטול</button>
            ) : !mine && free > 0 ? (
              <button type="button" className="st-btn" style={{ minHeight: 40 }} disabled={busy} onClick={() => act(() => joinRide(r.id, child.player_id))}>להצטרף</button>
            ) : null}
          </div>
        );
      })}
      {!mine && (
        <button type="button" className={need ? 'st-btn ghost' : 'st-btn line'} disabled={busy}
          onClick={() => act(() => setRideNeed(e.kind, e.id, child.player_id, need ? null : 'both'))}>
          {need ? 'כבר לא צריך טרמפ' : `צריך טרמפ ל${name}`}
        </button>
      )}
      {data.needs.filter((n) => n.player_id !== child.player_id).length > 0 && (
        <span className="st-mut">מחפשים טרמפ: {data.needs.filter((n) => n.player_id !== child.player_id).map((n) => n.first_name).join(', ')}</span>
      )}
      {!offer ? (
        <button type="button" className="st-btn plain" onClick={() => setOffer(true)}><Icon name="plus" size={16} /> יש לי מקום ברכב</button>
      ) : (
        <div className="st-form" style={{ display: 'grid', gap: 8 }}>
          <div className="st-seg">
            {(['to', 'from', 'both'] as RideDirection[]).map((d) => (
              <button key={d} type="button" className={dir === d ? 'on' : ''} onClick={() => setDir(d)}>{directionLabel[d]}</button>
            ))}
          </div>
          <div className="st-stepper" aria-label="מקומות פנויים">
            <button type="button" onClick={() => setSeats((s) => Math.max(1, s - 1))} aria-label="פחות">−</button>
            <input readOnly aria-label="מקומות פנויים" value={seats} />
            <button type="button" onClick={() => setSeats((s) => Math.min(8, s + 1))} aria-label="יותר">+</button>
          </div>
          <label>נקודת מפגש (לא חובה)<input maxLength={80} value={meet} onChange={(x) => setMeet(x.target.value)} /></label>
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={busy} onClick={() => act(async () => {
              await offerRide(e.kind, e.id, { direction: dir, seats, leavesAt: null, meetPoint: meet.trim(), note: '' });
              setOffer(false);
            })}>פרסום</button>
            <button type="button" className="st-btn plain" onClick={() => setOffer(false)}>ביטול</button>
          </div>
        </div>
      )}
    </div>
  );
}
