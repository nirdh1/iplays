/**
 * #matches/<teamId>: a team's matches, lineups and attendance.
 * Staff add matches, build lineups (any number per match, size from the sport
 * profile), publish them and mark attendance. Parents see the schedule, the
 * published lineups (their child highlighted) and the score.
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { BottomSheet } from '../components/shell';
import { Button, Card, EmptyState, MetaRow, SectionHeader, Segmented, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError, getRoster, isStaffRole, type Player } from '../lib/api';
import { addDays, isMissing, localIso, reasonLabel, todayYmd, ymd, type AbsenceReason } from '../lib/coachApi';
import { attendanceReport, attended, rateOf, type AttendanceCell } from '../lib/calendarApi';
import {
  addLineup,
  addMatch,
  attendanceSummary,
  competitionLabel,
  eventAttendance,
  getLineups,
  getMatches,
  getTeamLiveScores,
  getVenueLocations,
  matchIsLive,
  matchEndsAt,
  matchError,
  matchTimeLabel,
  matchVenueLabel,
  matchVenueName,
  publishLineup,
  removeLineup,
  saveLineup,
  setVenueLocation,
  updateMatch,
  wazeUrl,
  type AttendanceRow,
  type Competition,
  type Lineup,
  type LineupPlayer,
  type Match,
  type SummaryRow,
  type VenueLocation,
} from '../lib/matchApi';
import { slotLabel, sportProfile, type SportProfile } from '../lib/sports';
import { AttendanceSheet } from './AttendanceSheet';
import { LiveMatch } from './LiveMatch';
import '../theme/club.css';
import { IfaMatchOverrides } from './MatchOverrides';
import { ScheduleImportSheet } from './ScheduleImport';
import { IfaUpdateIcon } from '../components/IfaSteps';
import { FEDERATION } from '../lib/features';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'numeric' });
const errText = (e: unknown) => matchError(e) ?? friendlyError(e);

type LiveTotals = Map<string, { home: number; away: number }>;

export function MatchesScreen({ teamId, matchId, onBack }: { teamId: string; matchId?: string; onBack: () => void }) {
  const { session, teams } = useAuth();
  const team = teams.find((t) => t.id === teamId);
  const staff = isStaffRole(team?.role);
  const profile = sportProfile(team?.sport);
  const me = session!.user.id;

  const [tab, setTab] = useState<'matches' | 'attendance'>(profile.hasMatches ? 'matches' : 'attendance');
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [roster, setRoster] = useState<Player[]>([]);
  const [open, setOpen] = useState<Match | null>(null);
  const [liveTotals, setLiveTotals] = useState<LiveTotals>(new Map());
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, r, lt] = await Promise.all([getMatches(teamId), getRoster(teamId), getTeamLiveScores(teamId)]);
      setMatches(m);
      setRoster(r);
      setLiveTotals(lt);
      setOpen((cur) => (cur ? m.find((x) => x.id === cur.id) ?? null : null));
    } catch (e) {
      setMatches([]);
      setError(errText(e));
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Deep link #matches/<team>/<match> (e.g. the LIVE card on the home screen).
  useEffect(() => {
    if (matchId && matches) setOpen((cur) => cur ?? matches.find((x) => x.id === matchId) ?? null);
  }, [matchId, matches]);

  if (!team) {
    return (
      <div className="ip-stack">
        <Back onBack={onBack} title={tx('screens.MatchesScreen.0')} />
        <EmptyState icon="team" title={tx('screens.MatchesScreen.1')} text={tx('screens.MatchesScreen.2')} />
      </div>
    );
  }

  if (open) {
    return (
      <MatchDetail
        match={open}
        teamName={team.name}
        profile={profile}
        staff={staff}
        roster={roster}
        me={me}
        onBack={() => {
          setOpen(null);
          if (matchId) window.location.hash = `matches/${teamId}`;
          void load();
        }}
        onChanged={load}
      />
    );
  }

  const now = Date.now();
  const upcoming = (matches ?? []).filter((m) => matchEndsAt(m) >= now);
  const past = (matches ?? []).filter((m) => matchEndsAt(m) < now).reverse();

  return (
    <div className="ip-stack">
      <Back onBack={onBack} title={`${profile.hasMatches ? tx('screens.MatchesScreen.0') : tx('screens.MatchesScreen.3')} · ${team.name}`} />
      {staff && profile.hasMatches && (
        <Segmented
          items={[
            { id: 'matches', label: tx('screens.MatchesScreen.0') },
            { id: 'attendance', label: tx('screens.MatchesScreen.3') },
          ]}
          value={tab}
          onChange={setTab}
          label={tx('screens.MatchesScreen.4')}
        />
      )}
      {error && <p className="ip-error" role="alert">{error}</p>}

      {tab === 'attendance' ? (
        <AttendanceSummary teamId={teamId} />
      ) : matches === null ? (
        <p className="ip-muted ip-pad">{tx('screens.MatchesScreen.5')}</p>
      ) : (
        <>
          {/* staff and any parent of the team add games (owner, 2026-11-02) */}
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>
            {tx('screens.MatchesScreen.6')}
          </Button>
          {/* staff and any member of the team (a parent too) can load a schedule */}
          {profile.hasMatches && (
            <Button variant="secondary" icon="calendar" onClick={() => setImporting(true)}>
              {tx('screens.MatchesScreen.7')}
            </Button>
          )}
          <section>
            <SectionHeader
              title={tx('screens.MatchesScreen.8')}
              icon="calendar"
              extra={profile.hasMatches ? <IfaUpdateIcon label={tx('screens.MatchesScreen.9')} onClick={() => setImporting(true)} /> : undefined}
            />
            {upcoming.length === 0 ? (
              <Card>
                <EmptyState icon="ball" title={tx('screens.MatchesScreen.10')} text={staff ? tx('screens.MatchesScreen.11') : tx('screens.MatchesScreen.12')} />
              </Card>
            ) : (
              <div className="ip-stack ip-stack--tight">
                {upcoming.map((m) => (
                  <MatchCard key={m.id} m={m} profile={profile} live={liveTotals.get(m.id)} onOpen={() => setOpen(m)} />
                ))}
              </div>
            )}
          </section>
          {past.length > 0 && (
            <section>
              <SectionHeader title={tx('screens.MatchesScreen.13')} icon="trophy" />
              <div className="ip-stack ip-stack--tight">
                {past.map((m) => (
                  <MatchCard key={m.id} m={m} profile={profile} live={liveTotals.get(m.id)} onOpen={() => setOpen(m)} />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <ScheduleImportSheet
        open={importing}
        teamId={teamId}
        teamName={team.name}
        existing={matches ?? []}
        onClose={() => setImporting(false)}
        onDone={() => void load()}
      />
      <MatchSheet
        open={adding}
        profile={profile}
        onClose={() => setAdding(false)}
        onSave={async (input) => {
          await addMatch({ teamId, ...input });
          setAdding(false);
          await load();
        }}
      />
    </div>
  );
}

function Back({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <div className="ip-backbar">
      <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.MatchesScreen.14')} onClick={onBack}>
        <Icon name="back" size={20} />
      </button>
      <h1>{title}</h1>
      <span />
    </div>
  );
}

function Score({ m }: { m: Match }) {
  if (m.score_for == null || m.score_against == null) return null;
  const tone = m.score_for > m.score_against ? 'lime' : m.score_for < m.score_against ? 'live' : 'neutral';
  return (
    <Tag tone={tone}>
      <bdi dir="ltr">
        {m.score_for} : {m.score_against}
      </bdi>
    </Tag>
  );
}

function MatchCard({ m, profile, live, onOpen }: { m: Match; profile: SportProfile; live?: { home: number; away: number }; onOpen: () => void }) {
  const onNow = matchIsLive(m);
  return (
    <button type="button" className={`ip-card ip-card--padded ip-match-card ${m.status === 'canceled' ? 'is-canceled' : ''}`} onClick={onOpen}>
      <div className="ip-carpool-head">
        <strong>
          {m.home ? tx('screens.MatchesScreen.15') : tx('screens.MatchesScreen.16')}{' '}{tx('screens.MatchesScreen.17')}{' '}{m.opponent}
        </strong>
        {m.status === 'canceled' ? (
          <Tag tone="warning">{tx('screens.MatchesScreen.18')}</Tag>
        ) : onNow ? (
          <Tag tone="live" icon="live">
            LIVE
            {live && (
              <bdi dir="ltr">
                {' '}
                {m.home ? live.home : live.away} : {m.home ? live.away : live.home}
              </bdi>
            )}
          </Tag>
        ) : m.score_for == null && live ? (
          <Score m={{ ...m, score_for: m.home ? live.home : live.away, score_against: m.home ? live.away : live.home }} />
        ) : m.score_for != null ? (
          <Score m={m} />
        ) : (
          <Tag tone="blue">{m.source === 'ifa' ? tx('screens.MatchesScreen.19') : competitionLabel[m.competition]}</Tag>
        )}
      </div>
      <MetaRow icon="clock">
        {fmtDate(m.starts_at)} · {matchTimeLabel(m)}
      </MetaRow>
      {matchVenueLabel(m) && <MetaRow icon="pin">{matchVenueLabel(m)}</MetaRow>}
      {profile.lineup && m.lineup_size && <span className="ip-list-row-sub">{tx('screens.MatchesScreen.20')}{' '}{m.lineup_size}</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ venue */

/** Navigate with Waze, and let a coach or parent save where the venue really is (kept for future games). */
function VenueCard({ match }: { match: Match }) {
  const name = matchVenueName(match);
  const [loc, setLoc] = useState<VenueLocation | null>(null);
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!name) return;
    void getVenueLocations([name]).then((m) => setLoc(m.get(name) ?? null));
  }, [name]);

  if (!name) return null;
  const guess = !match.venue;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await setVenueLocation(name, address);
      setLoc((await getVenueLocations([name])).get(name) ?? null);
      setEditing(false);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="ip-venue">
        <div className="ip-venue-text">
          <strong>{guess ? tx('screens.MatchesScreen.21', { v0: name }) : name}</strong>
          <span className="ip-list-row-sub">
            {loc?.address ? loc.address : tx('screens.MatchesScreen.22')}
            {guess && tx('screens.MatchesScreen.23')}
          </span>
        </div>
        <a className="ip-btn ip-btn--primary ip-btn--sm" href={wazeUrl(name, loc)} target="_blank" rel="noopener noreferrer">
          <Icon name="navigate" size={18} />
          <span>{tx('screens.MatchesScreen.24')}</span>
        </a>
      </div>
      {!editing ? (
        <button type="button" className="ip-link-btn" onClick={() => { setAddress(loc?.address ?? ''); setEditing(true); }}>
          {loc?.address ? tx('screens.MatchesScreen.25') : tx('screens.MatchesScreen.26')}
        </button>
      ) : (
        <form className="ip-form" onSubmit={(e) => void save(e)}>
          <Field label={tx('screens.MatchesScreen.27', { v0: name })}>
            <input id="venue-address" className="ip-input" value={address} onChange={(e) => setAddress(e.target.value.slice(0, 200))} placeholder={tx('screens.MatchesScreen.28')} />
          </Field>
          <Err error={error} />
          <div className="ip-btn-row">
            <Button type="submit" variant="primary" size="sm" disabled={busy || address.trim().length < 3}>
              {busy ? tx('screens.MatchesScreen.29') : tx('screens.MatchesScreen.30')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              {tx('screens.MatchesScreen.31')}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------------- detail */

function MatchDetail({
  match,
  teamName,
  profile,
  staff,
  roster,
  me,
  onBack,
  onChanged,
}: {
  match: Match;
  teamName: string;
  profile: SportProfile;
  staff: boolean;
  roster: Player[];
  me: string;
  onBack: () => void;
  onChanged: () => Promise<void>;
}) {
  const [lineups, setLineups] = useState<Lineup[] | null>(null);
  const [att, setAtt] = useState<AttendanceRow[]>([]);
  const [attOpen, setAttOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [score, setScore] = useState({ f: match.score_for?.toString() ?? '', a: match.score_against?.toString() ?? '' });
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([getLineups(match.id), staff ? eventAttendance('match', match.id).catch(() => []) : Promise.resolve([])]);
      setLineups(l);
      setAtt(a);
    } catch (e) {
      setLineups([]);
      setError(errText(e));
    }
  }, [match.id, staff]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errText(e));
    }
  };

  const names = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster]);
  const mine = new Set(roster.filter((p) => p.guardians.includes(me)).map((p) => p.id));
  const expected = new Map(att.map((r) => [r.player_id, r]));

  return (
    <div className="ip-stack">
      <Back onBack={onBack} title={tx('screens.MatchesScreen.32', { v0: match.opponent })} />
      <Card tone="navy" className="ip-team-hero">
        <div className="ip-match-hero">
          <span>
            {match.home ? tx('screens.MatchesScreen.33') : tx('screens.MatchesScreen.34')} · {competitionLabel[match.competition]}
            {FEDERATION && match.source === 'ifa' && tx('screens.MatchesScreen.35')}
          </span>
          <strong>
            {fmtDate(match.starts_at)} · {matchTimeLabel(match)}
          </strong>
          {matchVenueLabel(match) && <span className="ip-on-navy-muted">{matchVenueLabel(match)}</span>}
          {match.ifa_status === 'postponed' && <Tag tone="warning">{tx('screens.MatchesScreen.36')}</Tag>}
          {match.score_for != null && match.score_against != null && (
            <strong className="ip-match-score" dir="ltr">
              {match.score_for} : {match.score_against}
            </strong>
          )}
          {match.status === 'canceled' && <Tag tone="warning">{tx('screens.MatchesScreen.37')}</Tag>}
        </div>
      </Card>
      {error && <p className="ip-error" role="alert">{error}</p>}

      {profile.hasMatches && <LiveMatch match={match} teamName={teamName} profile={profile} roster={roster} me={me} />}

      <VenueCard match={match} />

      {saved && <p className="ip-muted" role="status">{saved}</p>}

      {/* parents: change a club game, or the time / venue of an IFA game; everyone in the team is notified */}
      {!staff && (
        <Card>
          {match.source === 'ifa' ? (
            <IfaMatchOverrides match={match} onChanged={onChanged} limited />
          ) : (
            <>
              <p className="ip-muted">{tx('screens.MatchesScreen.38')}</p>
              <div className="ip-btn-row">
                {match.status !== 'canceled' && (
                  <Button variant="secondary" size="sm" icon="calendar" onClick={() => setEditing(true)}>
                    {tx('screens.MatchesScreen.39')}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={match.status === 'canceled' ? 'undo' : 'close'}
                  onClick={() =>
                    (match.status === 'canceled' || confirm(tx('screens.MatchesScreen.40'))) &&
                    void run(async () => {
                      await updateMatch(match.id, { status: match.status === 'canceled' ? 'scheduled' : 'canceled' });
                      await onChanged();
                    })
                  }
                >
                  {match.status === 'canceled' ? tx('screens.MatchesScreen.41') : tx('screens.MatchesScreen.42')}
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {staff && (
        <Card>
          {match.source === 'ifa' ? (
            <IfaMatchOverrides match={match} onChanged={onChanged} />
          ) : (
          <form
            className="ip-match-score-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await updateMatch(match.id, {
                  score_for: score.f === '' ? null : Number(score.f),
                  score_against: score.a === '' ? null : Number(score.a),
                  status: score.f !== '' && score.a !== '' ? 'played' : match.status === 'played' ? 'scheduled' : match.status,
                });
                await onChanged();
              });
            }}
          >
            <Field label={tx('screens.MatchesScreen.43', { v0: profile.scoreLabel })}>
              <input id="sc-for" className="ip-input" inputMode="numeric" dir="ltr" value={score.f} onChange={(e) => setScore({ ...score, f: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
            </Field>
            <Field label={match.opponent}>
              <input id="sc-against" className="ip-input" inputMode="numeric" dir="ltr" value={score.a} onChange={(e) => setScore({ ...score, a: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
            </Field>
            <Button type="submit" variant="secondary" size="sm">
              {tx('screens.MatchesScreen.44')}
            </Button>
          </form>
          )}
          <div className="ip-btn-row">
            <Button variant="secondary" size="sm" icon="check" onClick={() => setAttOpen(true)}>
              {tx('screens.MatchesScreen.45')}
            </Button>
            {match.source !== 'ifa' && match.status !== 'canceled' && (
              <Button variant="secondary" size="sm" icon="calendar" onClick={() => setEditing(true)}>
                {tx('screens.MatchesScreen.39')}
              </Button>
            )}
            {match.source !== 'ifa' && (
            <Button
              variant="ghost"
              size="sm"
              icon={match.status === 'canceled' ? 'undo' : 'close'}
              onClick={() => void run(async () => {
                await updateMatch(match.id, { status: match.status === 'canceled' ? 'scheduled' : 'canceled' });
                await onChanged();
              })}
            >
              {match.status === 'canceled' ? tx('screens.MatchesScreen.41') : tx('screens.MatchesScreen.42')}
            </Button>
            )}
          </div>
        </Card>
      )}

      {profile.lineup && match.lineup_size && (
        <section>
          <SectionHeader title={tx('screens.MatchesScreen.46')} icon="team" />
          {lineups === null ? (
            <p className="ip-muted ip-pad">{tx('screens.MatchesScreen.5')}</p>
          ) : lineups.length === 0 ? (
            <Card>
              <EmptyState icon="team" title={staff ? tx('screens.MatchesScreen.47') : tx('screens.MatchesScreen.48')} text={staff ? tx('screens.MatchesScreen.49', { v0: match.lineup_size }) : tx('screens.MatchesScreen.50')} />
            </Card>
          ) : (
            <div className="ip-stack ip-stack--tight">
              {lineups.map((l) =>
                staff ? (
                  <LineupEditor
                    key={l.id}
                    lineup={l}
                    all={lineups}
                    size={match.lineup_size!}
                    profile={profile}
                    roster={roster}
                    expected={expected}
                    onSave={(players, label) => run(() => saveLineup(l.id, players, label))}
                    onPublish={(p) => run(() => publishLineup(l.id, p))}
                    onRemove={() => confirm(tx('screens.MatchesScreen.51', { v0: l.label })) && run(() => removeLineup(l.id))}
                  />
                ) : (
                  <LineupView key={l.id} lineup={l} profile={profile} names={names} mine={mine} />
                ),
              )}
            </div>
          )}
          {staff && (
            <div className="ip-btn-row">
              <Button variant="secondary" icon="plus" onClick={() => void run(() => addLineup(match.id))}>
                {lineups?.length ? tx('screens.MatchesScreen.52') : tx('screens.MatchesScreen.53')}
              </Button>
            </div>
          )}
        </section>
      )}

      {!staff && <p className="ip-footnote">{tx('screens.MatchesScreen.54')}</p>}

      <MatchSheet
        open={editing}
        profile={profile}
        initial={match}
        onClose={() => setEditing(false)}
        onSave={async (m) => {
          await updateMatch(match.id, {
            starts_at: m.startsAt,
            opponent: m.opponent.trim(),
            home: m.home,
            venue: m.venue.trim(),
            competition: m.competition,
            lineup_size: m.lineupSize,
          });
          setEditing(false);
          setSaved(tx('screens.MatchesScreen.55'));
          await onChanged();
        }}
      />
      {attOpen && <AttendanceSheet kind="match" eventId={match.id} title={tx('screens.MatchesScreen.56', { v0: match.opponent })} onClose={() => { setAttOpen(false); void load(); }} />}
    </div>
  );
}

function LineupView({ lineup, profile, names, mine }: { lineup: Lineup; profile: SportProfile; names: Map<string, Player>; mine: Set<string> }) {
  const starters = lineup.players.filter((p) => p.slot != null).sort((a, b) => a.slot! - b.slot!);
  const bench = lineup.players.filter((p) => p.slot == null);
  const name = (id: string) => {
    const p = names.get(id);
    return p ? `${p.first_name} ${p.last_name}`.trim() : tx('screens.MatchesScreen.57');
  };
  return (
    <Card>
      <div className="ip-carpool-head">
        <strong>{lineup.label}</strong>
        <Tag tone="lime" icon="check">{tx('screens.MatchesScreen.58')}</Tag>
      </div>
      <ol className="ip-lineup">
        {starters.map((p) => (
          <li key={p.player_id} className={mine.has(p.player_id) ? 'is-mine' : ''}>
            <span className="ip-lineup-slot">{positionLabel(p.position) || slotLabel(profile, p.slot!)}</span>
            <strong>{name(p.player_id)}</strong>
            {mine.has(p.player_id) && <Tag tone="lime">{tx('screens.MatchesScreen.59')}</Tag>}
          </li>
        ))}
      </ol>
      {bench.length > 0 && (
        <p className="ip-muted">
          {tx('screens.MatchesScreen.60')}{' '}{bench.map((p) => name(p.player_id)).join(', ')}
        </p>
      )}
    </Card>
  );
}

function LineupEditor({
  lineup,
  all,
  size,
  profile,
  roster,
  expected,
  onSave,
  onPublish,
  onRemove,
}: {
  lineup: Lineup;
  all: Lineup[];
  size: number;
  profile: SportProfile;
  roster: Player[];
  expected: Map<string, AttendanceRow>;
  onSave: (players: LineupPlayer[], label: string) => void;
  onPublish: (publish: boolean) => void;
  onRemove: () => void;
}) {
  const initSlots = () => Array.from({ length: size }, (_, i) => lineup.players.find((p) => p.slot === i + 1)?.player_id ?? '');
  const [label, setLabel] = useState(lineup.label);
  const [slots, setSlots] = useState<string[]>(initSlots);
  const [bench, setBench] = useState<string[]>(lineup.players.filter((p) => p.slot == null).map((p) => p.player_id));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setLabel(lineup.label);
    setSlots(initSlots());
    setBench(lineup.players.filter((p) => p.slot == null).map((p) => p.player_id));
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineup]);

  // players already in another lineup of this match
  const elsewhere = new Set(all.filter((l) => l.id !== lineup.id).flatMap((l) => l.players.map((p) => p.player_id)));
  const used = new Set([...slots.filter(Boolean), ...bench]);
  const note = (id: string) => {
    const r = expected.get(id);
    return r && r.effective !== 'coming' && r.effective !== 'present' ? ` (${r.effective === 'late' ? tx('screens.MatchesScreen.61') : tx('screens.MatchesScreen.62')})` : '';
  };
  const label_ = (p: Player) => `${p.shirt_number != null ? `${p.shirt_number} · ` : ''}${p.first_name} ${p.last_name}${note(p.id)}`;
  const free = roster.filter((p) => !elsewhere.has(p.id));

  const players: LineupPlayer[] = [
    ...slots.flatMap((id, i) => (id ? [{ player_id: id, slot: i + 1, position: '' }] : [])),
    ...bench.map((id) => ({ player_id: id, slot: null, position: '' })),
  ];

  return (
    <Card className="ip-lineup-edit">
      <div className="ip-carpool-head">
        <input
          className="ip-input ip-lineup-label"
          value={label}
          aria-label={tx('screens.MatchesScreen.63')}
          onChange={(e) => {
            setLabel(e.target.value.slice(0, 30));
            setDirty(true);
          }}
        />
        {lineup.published_at ? <Tag tone="lime" icon="check">{tx('screens.MatchesScreen.58')}</Tag> : <Tag>{tx('screens.MatchesScreen.64')}</Tag>}
      </div>
      <ol className="ip-lineup">
        {slots.map((id, i) => (
          <li key={i}>
            <span className="ip-lineup-slot">
              {i + 1} · {slotLabel(profile, i + 1)}
            </span>
            <select
              className="ip-input ip-club-select"
              value={id}
              aria-label={tx('screens.MatchesScreen.65', { v0: i + 1 })}
              onChange={(e) => {
                const v = e.target.value;
                setSlots((s) => s.map((x, j) => (j === i ? v : x)));
                setBench((b) => b.filter((x) => x !== v));
                setDirty(true);
              }}
            >
              <option value="">—</option>
              {free
                .filter((p) => p.id === id || !used.has(p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {label_(p)}
                  </option>
                ))}
            </select>
          </li>
        ))}
      </ol>
      <p className="ip-list-row-sub">{tx('screens.MatchesScreen.66')}</p>
      <div className="ip-lineup-bench">
        {free
          .filter((p) => !slots.includes(p.id))
          .map((p) => {
            const on = bench.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={on ? 'is-on' : ''}
                onClick={() => {
                  setBench((b) => (on ? b.filter((x) => x !== p.id) : [...b, p.id]));
                  setDirty(true);
                }}
              >
                {p.first_name}
                {note(p.id)}
              </button>
            );
          })}
      </div>
      <div className="ip-btn-row">
        <Button variant="primary" size="sm" disabled={!dirty} onClick={() => onSave(players, label)}>
          {tx('screens.MatchesScreen.30')}
        </Button>
        <Button variant="secondary" size="sm" disabled={dirty} onClick={() => onPublish(!lineup.published_at)}>
          {lineup.published_at ? tx('screens.MatchesScreen.67') : tx('screens.MatchesScreen.68')}
        </Button>
        {!lineup.published_at && (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            {tx('screens.MatchesScreen.69')}
          </Button>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------- new match */

const hhmmOf = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function MatchSheet({
  open,
  profile,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  profile: SportProfile;
  /** edit this game instead of adding a new one */
  initial?: Match | null;
  onClose: () => void;
  onSave: (m: { startsAt: string; opponent: string; home: boolean; venue: string; competition: Competition; lineupSize: number | null }) => Promise<void>;
}) {
  const blank = () =>
    initial
      ? {
          date: ymd(new Date(initial.starts_at)),
          time: initial.time_confirmed === false ? '' : hhmmOf(initial.starts_at),
          opponent: initial.opponent,
          home: initial.home,
          venue: initial.venue ?? '',
          competition: initial.competition,
          size: initial.lineup_size ?? profile.lineup?.defaultSize ?? 0,
        }
      : { date: addDays(todayYmd(), 7), time: '10:00', opponent: '', home: true, venue: '', competition: 'league' as Competition, size: profile.lineup?.defaultSize ?? 0 };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setF(blank());
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial?.id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({ startsAt: localIso(f.date, f.time), opponent: f.opponent, home: f.home, venue: f.venue, competition: f.competition, lineupSize: profile.lineup ? f.size : null });
      if (!initial) setF({ ...f, opponent: '', venue: '' });
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={initial ? tx('screens.MatchesScreen.39') : tx('screens.MatchesScreen.70')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.MatchesScreen.71')}>
          <input id="m-opp" className="ip-input" value={f.opponent} onChange={(e) => setF({ ...f, opponent: e.target.value.slice(0, 60) })} placeholder={tx('screens.MatchesScreen.72')} required />
        </Field>
        <div className="ip-field-row">
          <Field label={tx('screens.MatchesScreen.73')}>
            <input id="m-date" className="ip-input" type="date" dir="ltr" value={f.date} min={ymd(new Date(Date.now() - 365 * 864e5))} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={tx('screens.MatchesScreen.74')}>
            <input id="m-time" className="ip-input" type="time" dir="ltr" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} required />
          </Field>
        </div>
        <Segmented
          items={[
            { id: 'home', label: tx('screens.MatchesScreen.15') },
            { id: 'away', label: tx('screens.MatchesScreen.16') },
          ]}
          value={f.home ? 'home' : 'away'}
          onChange={(v) => setF({ ...f, home: v === 'home' })}
          label={tx('screens.MatchesScreen.75')}
        />
        <Field label={tx('screens.MatchesScreen.76')}>
          <input id="m-venue" className="ip-input" value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value.slice(0, 80) })} placeholder={tx('screens.MatchesScreen.77')} />
        </Field>
        <div className="ip-field-row">
          <Field label={tx('screens.MatchesScreen.78')}>
            <select id="m-comp" className="ip-input" value={f.competition} onChange={(e) => setF({ ...f, competition: e.target.value as Competition })}>
              {(Object.keys(competitionLabel) as Competition[]).map((c) => (
                <option key={c} value={c}>
                  {competitionLabel[c]}
                </option>
              ))}
            </select>
          </Field>
          {profile.lineup && profile.lineup.sizes.length > 1 && (
            <Field label={tx('screens.MatchesScreen.79')}>
              <select id="m-size" className="ip-input" value={f.size} onChange={(e) => setF({ ...f, size: Number(e.target.value) })}>
                {profile.lineup.sizes.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || !f.opponent.trim()}>
          {busy ? tx('screens.MatchesScreen.29') : initial ? tx('screens.MatchesScreen.80') : tx('screens.MatchesScreen.81')}
        </Button>
      </form>
    </BottomSheet>
  );
}

/* -------------------------------------------------------- attendance tab */

type Period = '7' | '30' | '90' | '365';
type KindFilter = 'all' | 'training' | 'match';

/**
 * Attendance report: per player over a period, filtered by activity type,
 * absence reason and player; tap a player for the events they missed.
 * Falls back to the older per-player summary before the calendar migration.
 */
function AttendanceSummary({ teamId }: { teamId: string }) {
  const [days, setDays] = useState<Period>('30');
  const [kind, setKind] = useState<KindFilter>('all');
  const [reason, setReason] = useState<'all' | AbsenceReason>('all');
  const [player, setPlayer] = useState<string>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [cells, setCells] = useState<AttendanceCell[] | null>(null);
  const [legacy, setLegacy] = useState<SummaryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCells(null);
    setError(null);
    const from = addDays(todayYmd(), -Number(days));
    attendanceReport(teamId, from, todayYmd())
      .then((c) => {
        setCells(c);
        setLegacy(null);
      })
      .catch((e) => {
        if (!isMissing(e)) {
          setCells([]);
          setError(errText(e));
          return;
        }
        attendanceSummary(teamId, from, todayYmd())
          .then((r) => {
            setLegacy(r);
            setCells([]);
          })
          .catch((e2) => {
            setCells([]);
            setError(errText(e2));
          });
      });
  }, [teamId, days]);

  const players = useMemo(() => {
    const m = new Map<string, string>();
    (cells ?? []).forEach((c) => m.set(c.player_id, `${c.first_name} ${c.last_name}`.trim()));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'he'));
  }, [cells]);

  const filtered = (cells ?? []).filter((c) => (kind === 'all' || c.kind === kind) && (player === 'all' || c.player_id === player));
  const rows = players
    .filter(([id]) => player === 'all' || id === player)
    .map(([id, name]) => {
      const mine = filtered.filter((c) => c.player_id === id);
      const missed = mine.filter((c) => !attended(c.status));
      return {
        id,
        name,
        events: mine.length,
        present: mine.filter((c) => c.status === 'present').length,
        late: mine.filter((c) => c.status === 'late').length,
        absent: missed.length,
        byReason: reason === 'all' ? missed.length : missed.filter((c) => c.reason === reason).length,
        rate: rateOf(mine),
        missed,
      };
    })
    .filter((r) => reason === 'all' || r.byReason > 0)
    .sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  const teamRate = rateOf(filtered);
  const reasonsSeen = [...new Set(filtered.filter((c) => c.reason && !attended(c.status)).map((c) => c.reason as AbsenceReason))];

  return (
    <section className="ip-stack ip-stack--tight">
      <Segmented
        items={[
          { id: '7', label: tx('screens.MatchesScreen.82') },
          { id: '30', label: tx('screens.MatchesScreen.83') },
          { id: '90', label: tx('screens.MatchesScreen.84') },
          { id: '365', label: tx('screens.MatchesScreen.85') },
        ]}
        value={days}
        onChange={setDays}
        label={tx('screens.MatchesScreen.86')}
      />
      {!legacy && (
        <>
          <Segmented
            items={[
              { id: 'all', label: tx('screens.MatchesScreen.87') },
              { id: 'training', label: tx('screens.MatchesScreen.88') },
              { id: 'match', label: tx('screens.MatchesScreen.0') },
            ]}
            value={kind}
            onChange={setKind}
            label={tx('screens.MatchesScreen.89')}
          />
          <div className="ip-field-row">
            <Field label={tx('screens.MatchesScreen.57')}>
              <select className="ip-input" value={player} onChange={(e) => setPlayer(e.target.value)}>
                <option value="all">{tx('screens.MatchesScreen.90')}</option>
                {players.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('screens.MatchesScreen.91')}>
              <select className="ip-input" value={reason} onChange={(e) => setReason(e.target.value as 'all' | AbsenceReason)}>
                <option value="all">{tx('screens.MatchesScreen.92')}</option>
                {(Object.keys(reasonLabel) as AbsenceReason[]).map((r) => (
                  <option key={r} value={r}>
                    {reasonLabel[r]}
                    {reasonsSeen.includes(r) ? '' : tx('screens.MatchesScreen.93')}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {cells && cells.length > 0 && (
            <p className="ip-muted">
              {tx('screens.MatchesScreen.94')}{' '}<strong>{teamRate == null ? '–' : `${teamRate}%`}</strong> · {filtered.length}{' '}{tx('screens.MatchesScreen.95')}
            </p>
          )}
        </>
      )}
      <p className="ip-footnote">{tx('screens.MatchesScreen.96')}</p>
      {error && <p className="ip-error" role="alert">{error}</p>}
      <Card padded={false}>
        {cells === null ? (
          <p className="ip-muted ip-pad">{tx('screens.MatchesScreen.5')}</p>
        ) : legacy ? (
          <ul className="ip-att-summary">
            {legacy.map((r) => (
              <li key={r.player_id}>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {r.first_name} {r.last_name}
                  </span>
                  <span className="ip-list-row-sub">
                    {r.events}{' '}{tx('screens.MatchesScreen.97')}{' '}{r.present}{' '}{tx('screens.MatchesScreen.98')}{' '}{r.late}{' '}{tx('screens.MatchesScreen.99')}{' '}{r.absent}{' '}{tx('screens.MatchesScreen.100')}
                  </span>
                </span>
                <strong className={`ip-att-rate ${r.rate != null && r.rate < 70 ? 'is-low' : ''}`}>{r.rate == null ? '–' : `${r.rate}%`}</strong>
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <p className="ip-muted ip-pad">{tx('screens.MatchesScreen.101')}</p>
        ) : (
          <ul className="ip-att-summary">
            {rows.map((r) => (
              <li key={r.id} className="ip-att-row">
                <button type="button" className="ip-att-row-btn" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">{r.name}</span>
                    <span className="ip-list-row-sub">
                      {r.events}{' '}{tx('screens.MatchesScreen.97')}{' '}{r.present}{' '}{tx('screens.MatchesScreen.98')}{' '}{r.late}{' '}{tx('screens.MatchesScreen.99')}{' '}{r.absent}{' '}{tx('screens.MatchesScreen.100')}
                      {reason !== 'all' ? ` · ${r.byReason} ${reasonLabel[reason]}` : ''}
                    </span>
                  </span>
                  <strong className={`ip-att-rate ${r.rate != null && r.rate < 70 ? 'is-low' : ''}`}>{r.rate == null ? '–' : `${r.rate}%`}</strong>
                </button>
                {open === r.id && (
                  <ul className="ip-att-missed">
                    {r.missed.length === 0 && <li className="ip-muted">{tx('screens.MatchesScreen.102')}</li>}
                    {r.missed
                      .filter((c) => reason === 'all' || c.reason === reason)
                      .map((c) => (
                        <li key={c.kind + c.event_id}>
                          {new Date(c.starts_at).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' })} · {c.kind === 'match' ? tx('screens.MatchesScreen.103') : tx('screens.MatchesScreen.104')} · {c.title}
                          {' · '}
                          {c.status === 'excused' ? tx('screens.MatchesScreen.105') : tx('screens.MatchesScreen.100')}
                          {c.reason ? ` (${reasonLabel[c.reason] ?? c.reason})` : c.source === 'mark' ? tx('screens.MatchesScreen.106') : ''}
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
