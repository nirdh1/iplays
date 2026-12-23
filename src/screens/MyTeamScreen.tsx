/**
 * Real team management (backend mode): invite parents, roster with shirt
 * numbers, claim/add your child, member list with roles.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { InitialsAvatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, SectionHeader, Segmented, TeamCrest } from '../components/ui';
import { BottomSheet } from '../components/shell';
import {
  addMyChild,
  addPlayer,
  claimPlayer,
  friendlyError,
  getInviteCode,
  getMembers,
  getRoster,
  inviteLink,
  newInviteCode,
  roleLabel,
  sportLabel,
  type Member,
  type Player,
  isStaffRole,
} from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { Err, Field } from '../components/form';
import { joinError, PARENT_DECLARATION, pendingJoinRequests, reviewJoinRequest, type PendingRequest } from '../lib/joinApi';
import { TeamLinkShare } from './TeamLinkShare';
import { IfaTeamLink } from './IfaTeamLink';
import { teamIfaCoaches, type IfaCoach } from '../lib/ifaApi';
import { ChildDetailsSheet } from './ChildDetailsSheet';
import { sportProfile } from '../lib/sports';
import { endAssignment } from '../lib/clubApi';
import { RosterReviewSection } from './RosterReview';
import { LeagueTableSection } from './LeagueTable';
import { RosterFromFileSheet } from './ScreenshotUpdates';
import { IfaUpdateIcon } from '../components/IfaSteps';
import { GallerySection } from './GallerySection';
import { TeamDirectorySection } from './ContactsSection';
import { FEDERATION } from '../lib/features';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

type TeamTab = 'team' | 'contacts' | 'gallery';
const tabOf = (t?: string): TeamTab => (t === 'gallery' || t === 'contacts' ? t : 'team');

export function MyTeamScreen({ teamId, tab: initialTab, onBack }: { teamId: string; tab?: string; onBack: () => void }) {
  const { session, teams, refresh } = useAuth();
  const me = session!.user.id;
  const team = teams.find((t) => t.id === teamId);
  const staff = isStaffRole(team?.role);
  const [roster, setRoster] = useState<Player[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'player' | 'child' | 'rosterFile'>(null);
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [details, setDetails] = useState<Player | null>(null);
  const [claim, setClaim] = useState<Player | null>(null);
  const [showRoster, setShowRoster] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [tab, setTab] = useState<TeamTab>(tabOf(initialTab));
  const [coaches, setCoaches] = useState<IfaCoach[]>([]);
  useEffect(() => {
    let live = true;
    void teamIfaCoaches(teamId).then((c) => live && setCoaches(c));
    return () => {
      live = false;
    };
  }, [teamId]);
  useEffect(() => {
    if (initialTab === 'gallery' || initialTab === 'contacts') setTab(initialTab);
  }, [initialTab]);
  const changeTab = (t: TeamTab) => {
    setTab(t);
    // keep the tab in the address so a notification / back button lands on it
    window.history.replaceState(null, '', `#myteam/${teamId}${t === 'team' ? '' : `/${t}`}`);
  };

  const load = useCallback(async () => {
    try {
      const [r, m] = await Promise.all([getRoster(teamId), getMembers(teamId)]);
      setRoster(r);
      setMembers(m);
      // join requests: the server returns only what this user may approve (staff, or a parent
      // already in a team that has no staff); for everyone else the list is empty
      setRequests(await pendingJoinRequests(teamId).catch(() => []));
      if (staff) {
        setCode((await getInviteCode(teamId)) ?? (await newInviteCode(teamId)));
      }
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [teamId, staff]);

  useEffect(() => {
    void load();
  }, [load]);

  // Staff take a player off the team. History is kept (assignment ended, not deleted).
  async function removePlayer(p: Player) {
    if (!window.confirm(tx('screens.MyTeamScreen.0', { v0: p.first_name, v1: p.last_name }))) return;
    setRemoving(p.id);
    setError(null);
    try {
      await endAssignment(p.id, teamId, tx('screens.MyTeamScreen.1'));
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setRemoving(null);
    }
  }

  if (!team) {
    return (
      <div className="ip-stack">
        <BackBar onBack={onBack} title={tx('screens.MyTeamScreen.2')} />
        <EmptyState icon="team" title={tx('screens.MyTeamScreen.3')} text={tx('screens.MyTeamScreen.4')} />
      </div>
    );
  }

  const mineCount = roster?.filter((p) => p.guardians.includes(me)).length ?? 0;
  // A parent whose child is already linked sees their child first; the full roster stays folded.
  const collapse = !staff && mineCount > 0;

  return (
    <div className="ip-stack">
      <BackBar onBack={onBack} title={tx('screens.MyTeamScreen.5')} />

      <Card tone="navy" className="ip-team-hero">
        <div className="ip-team-hero-id">
          <TeamCrest name={team.club || team.name} tone="lime" size={56} />
          <div>
            <h1>{team.name}</h1>
            {team.club && <p>{team.club}</p>}
            <p className="ip-on-navy-muted">
              {sportLabel[team.sport]}{' '}{tx('screens.MyTeamScreen.6')}{' '}{team.season} · {roleLabel[team.role]}
            </p>
            {FEDERATION && coaches.length > 0 && (
              <p className="ip-team-coach" title={tx('screens.MyTeamScreen.7')}>
                {coaches[0].role.includes('מאמן הקבוצה') ? tx('screens.MyTeamScreen.8') : coaches[0].role}: <strong>{coaches[0].name}</strong>
                {coaches.length > 1 && <span className="ip-on-navy-muted"> · {coaches.slice(1, 3).map((c) => `${c.role.split(',')[0]}: ${c.name}`).join(' · ')}</span>}
                <span className="ip-on-navy-muted">{' '}{tx('screens.MyTeamScreen.9')}</span>
              </p>
            )}
            <IfaTeamLink teamId={teamId} />
          </div>
        </div>
      </Card>

      <Segmented<TeamTab>
        label={tx('screens.MyTeamScreen.10')}
        items={[
          { id: 'team', label: tx('screens.MyTeamScreen.2') },
          { id: 'contacts', label: tx('screens.MyTeamScreen.11') },
          { id: 'gallery', label: tx('screens.MyTeamScreen.12') },
        ]}
        value={tab}
        onChange={changeTab}
      />

      {tab === 'gallery' ? (
        <GallerySection teamId={teamId} />
      ) : tab === 'contacts' ? (
        <TeamDirectorySection teamId={teamId} />
      ) : (
      <>
      {error && <p className="ip-error" role="alert">{error}</p>}

      {staff && <RosterReviewSection teamId={teamId} onChanged={() => void load()} />}

      {requests.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.MyTeamScreen.13', { v0: requests.length })} icon="bell" />
          <Card padded={false}>
            {requests.map((r) => (
              <div key={r.id} className="ip-member ip-request">
                <InitialsAvatar name={r.requester || tx('screens.MyTeamScreen.14')} size={40} tone="blue" />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {r.requester || tx('screens.MyTeamScreen.14')}{' '}{tx('screens.MyTeamScreen.15')}{' '}{r.child_name}
                  </span>
                  <span className="ip-list-row-sub">
                    {[r.birth_year && tx('screens.MyTeamScreen.16', { v0: r.birth_year }), r.player_id ? tx('screens.MyTeamScreen.17') : tx('screens.MyTeamScreen.18'), tx('screens.MyTeamScreen.19'), r.message].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="ip-find-actions">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      reviewJoinRequest(r.id, true)
                        .then(load)
                        .catch((e) => setError(joinError(e) ?? friendlyError(e)))
                    }
                  >
                    {tx('screens.MyTeamScreen.20')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      reviewJoinRequest(r.id, false)
                        .then(load)
                        .catch((e) => setError(joinError(e) ?? friendlyError(e)))
                    }
                  >
                    {tx('screens.MyTeamScreen.21')}
                  </Button>
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}

      {staff && code && (
        <section>
          <SectionHeader title={tx('screens.MyTeamScreen.22')} icon="plus" />
          <Card>
            <InviteShare code={code} teamName={team.name} />
          </Card>
        </section>
      )}

      <LeagueTableSection teamId={teamId} ourName={team.name} allowUpload={team.sport === 'football' || team.sport === 'basketball'} />

      <section>
        {collapse && (
          <>
            <SectionHeader title={mineCount > 1 ? tx('screens.MyTeamScreen.23') : tx('screens.MyTeamScreen.24')} icon="user" />
            <Card padded={false}>
              <ul className="ip-roster">
                {roster!.filter((p) => p.guardians.includes(me)).map((p) => (
                  <li key={p.id} className="is-mine">
                    <MyChildOpen p={p} />
                    <Button variant="secondary" size="sm" icon="user" onClick={() => setDetails(p)}>
                      {tx('screens.MyTeamScreen.25')}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
            <button type="button" className="ip-link" onClick={() => setShowRoster((v) => !v)} aria-expanded={showRoster}>
              {showRoster ? tx('screens.MyTeamScreen.26') : tx('screens.MyTeamScreen.27', { v0: roster!.length - mineCount })}
            </button>
          </>
        )}
        {(!collapse || showRoster) && (
        <>
        {!collapse && (
          <SectionHeader
            title={roster ? tx('screens.MyTeamScreen.28', { v0: roster.length }) : tx('screens.MyTeamScreen.29')}
            icon="team"
            extra={staff ? <IfaUpdateIcon label={tx('screens.MyTeamScreen.30')} onClick={() => setSheet('rosterFile')} /> : undefined}
          />
        )}
        <Card padded={false}>
          {roster === null ? (
            <p className="ip-muted ip-pad">{tx('screens.MyTeamScreen.31')}</p>
          ) : roster.length === 0 ? (
            <EmptyState icon="team" title={tx('screens.MyTeamScreen.32')} text={staff ? tx('screens.MyTeamScreen.33') : tx('screens.MyTeamScreen.34')} />
          ) : (
            <ul className="ip-roster">
              {/* When "my child" is already shown above, the expanded list holds only the rest of the squad. */}
              {(collapse ? roster.filter((p) => !p.guardians.includes(me)) : roster).map((p) => {
                const mine = p.guardians.includes(me);
                return (
                  <li key={p.id} className={mine ? 'is-mine' : ''}>
                    {mine ? (
                      <MyChildOpen p={p} />
                    ) : (
                      <>
                        <span className="ip-roster-no">{p.shirt_number ?? '–'}</span>
                        <InitialsAvatar name={`${p.first_name} ${p.last_name}`} size={40} tone="blue" />
                        <span className="ip-list-row-text">
                          <span className="ip-list-row-title">
                            {p.first_name} {p.last_name}
                          </span>
                          <span className="ip-list-row-sub">{[positionLabel(p.position), p.birth_year && tx('screens.MyTeamScreen.16', { v0: p.birth_year })].filter(Boolean).join(' · ') || ' '}</span>
                        </span>
                      </>
                    )}
                    {mine ? (
                      <Button variant="secondary" size="sm" icon="user" onClick={() => setDetails(p)}>
                        {tx('screens.MyTeamScreen.25')}
                      </Button>
                    ) : staff ? (
                      <>
                        <Button variant="secondary" size="sm" icon="career" onClick={() => (window.location.hash = `career/${p.id}`)}>
                          {tx('screens.MyTeamScreen.35')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon="close"
                          aria-label={tx('screens.MyTeamScreen.36', { v0: p.first_name })}
                          disabled={removing === p.id}
                          onClick={() => void removePlayer(p)}
                        >
                          {removing === p.id ? tx('screens.MyTeamScreen.37') : tx('screens.MyTeamScreen.38')}
                        </Button>
                      </>
                    ) : p.guardians.length === 0 ? (
                      <Button variant="secondary" size="sm" onClick={() => setClaim(p)}>
                        {tx('screens.MyTeamScreen.39')}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        </>
        )}
        <div className="ip-btn-row">
          {staff && (
            <Button variant="primary" icon="plus" onClick={() => setSheet('player')}>
              {tx('screens.MyTeamScreen.40')}
            </Button>
          )}
          <Button variant={staff ? 'secondary' : 'primary'} icon="user" onClick={() => setSheet('child')}>
            {mineCount ? tx('screens.MyTeamScreen.41') : tx('screens.MyTeamScreen.42')}
          </Button>
        </div>
      </section>

      <section>
        <SectionHeader title={tx('screens.MyTeamScreen.43')} icon="chat" />
        <Card>
          <TeamLinkShare teamId={teamId} teamName={team.name} />
        </Card>
      </section>

      <section>
        <SectionHeader title={tx('screens.MyTeamScreen.44', { v0: members.length })} icon="family" />
        <Card padded={false}>
          {members.map((m) => (
            <div key={m.user_id} className="ip-member">
              <InitialsAvatar name={m.full_name} size={40} tone={m.role === 'parent' ? 'blue' : 'navy'} />
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">
                  {m.full_name}
                  {m.user_id === me && <span className="ip-muted">{' '}{tx('screens.MyTeamScreen.45')}</span>}
                </span>
                <span className="ip-list-row-sub">{roleLabel[m.role]}</span>
              </span>
            </div>
          ))}
        </Card>
      </section>

      <section className="ip-stack ip-stack--tight">
        <button type="button" className="ip-card ip-card--padded ip-coach-entry" onClick={() => (window.location.hash = `matches/${teamId}`)}>
          <span className="ip-icon-tile ip-icon-tile--blue">
            <Icon name={sportProfile(team.sport).hasMatches ? 'ball' : 'check'} size={20} />
          </span>
          <span className="ip-list-row-text">
            <span className="ip-list-row-title">{sportProfile(team.sport).hasMatches ? tx('screens.MyTeamScreen.46') : tx('screens.MyTeamScreen.47')}</span>
            <span className="ip-list-row-sub">
              {sportProfile(team.sport).hasMatches
                ? staff
                  ? tx('screens.MyTeamScreen.48')
                  : tx('screens.MyTeamScreen.49')
                : tx('screens.MyTeamScreen.50')}
            </span>
          </span>
          <Icon name="chevron" size={18} className="ip-muted" />
        </button>
        <button type="button" className="ip-card ip-card--padded ip-coach-entry" onClick={() => (window.location.hash = `fund/${teamId}`)}>
          <span className="ip-icon-tile ip-icon-tile--blue">
            <Icon name="wallet" size={20} />
          </span>
          <span className="ip-list-row-text">
            <span className="ip-list-row-title">{tx('screens.MyTeamScreen.51')}</span>
            <span className="ip-list-row-sub">{tx('screens.MyTeamScreen.52')}</span>
          </span>
          <Icon name="chevron" size={18} className="ip-muted" />
        </button>
        <button type="button" className="ip-card ip-card--padded ip-coach-entry" onClick={() => (window.location.hash = `coach/${teamId}`)}>
          <span className="ip-icon-tile ip-icon-tile--lime">
            <Icon name="whistle" size={20} />
          </span>
          <span className="ip-list-row-text">
            <span className="ip-list-row-title">{tx('screens.MyTeamScreen.53')}</span>
            <span className="ip-list-row-sub">{staff ? tx('screens.MyTeamScreen.54') : tx('screens.MyTeamScreen.55')}</span>
          </span>
          <Icon name="chevron" size={18} className="ip-muted" />
        </button>
      </section>

      </>
      )}

      <ChildDetailsSheet player={details} teamId={teamId} onClose={() => setDetails(null)} onSaved={load} />
      <DeclareSheet
        player={claim}
        onClose={() => setClaim(null)}
        onConfirm={async () => {
          await claimPlayer(claim!.id);
          setClaim(null);
          await load();
        }}
      />

      {staff && (
        <RosterFromFileSheet
          open={sheet === 'rosterFile'}
          teamId={teamId}
          teamName={team.name}
          roster={roster ?? []}
          onClose={() => setSheet(null)}
          onDone={() => void load()}
        />
      )}

      <PlayerSheet
        mode={sheet === 'rosterFile' ? null : sheet}
        onClose={() => setSheet(null)}
        onSave={async (p) => {
          if (sheet === 'player') await addPlayer(teamId, p);
          else await addMyChild(teamId, p);
          setSheet(null);
          await Promise.all([load(), refresh()]);
        }}
      />
    </div>
  );
}

/** The parent's own child in the roster: the whole row (number, photo, name) opens the child's full card. */
function MyChildOpen({ p }: { p: Player }) {
  return (
    <button
      type="button"
      className="ip-roster-open"
      onClick={() => (window.location.hash = `career/${p.id}`)}
      aria-label={tx('screens.MyTeamScreen.56', { v0: p.first_name, v1: p.last_name })}
    >
      <span className="ip-roster-no">{p.shirt_number ?? '–'}</span>
      <InitialsAvatar name={`${p.first_name} ${p.last_name}`} size={40} tone="lime" />
      <span className="ip-list-row-text">
        <span className="ip-list-row-title">
          {p.first_name} {p.last_name}
        </span>
        <span className="ip-list-row-sub">{[positionLabel(p.position), p.birth_year && tx('screens.MyTeamScreen.16', { v0: p.birth_year })].filter(Boolean).join(' · ') || ' '}</span>
      </span>
      <Icon name="chevron" size={18} className="ip-roster-open-chev" />
    </button>
  );
}

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <div className="ip-backbar">
      <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.MyTeamScreen.57')} onClick={onBack}>
        <Icon name="back" size={20} />
      </button>
      <h1>{title}</h1>
      <span />
    </div>
  );
}

function PlayerSheet({
  mode,
  onClose,
  onSave,
}: {
  mode: null | 'player' | 'child';
  onClose: () => void;
  onSave: (p: { first: string; last: string; number: number | null; position: string; birthYear: number | null }) => Promise<void>;
}) {
  const [f, setF] = useState({ first: '', last: '', number: '', position: '', birthYear: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declared, setDeclared] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        first: f.first,
        last: f.last,
        number: f.number ? Number(f.number) : null,
        position: f.position,
        birthYear: f.birthYear ? Number(f.birthYear) : null,
      });
      setF({ first: '', last: '', number: '', position: '', birthYear: '' });
      setDeclared(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={mode !== null} onClose={onClose} title={mode === 'child' ? tx('screens.MyTeamScreen.42') : tx('screens.MyTeamScreen.58')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <div className="ip-field-row">
          <Field label={tx('screens.MyTeamScreen.59')}>
            <input id="pl-first" className="ip-input" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} required />
          </Field>
          <Field label={tx('screens.MyTeamScreen.60')}>
            <input id="pl-last" className="ip-input" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} />
          </Field>
        </div>
        <div className="ip-field-row">
          <Field label={tx('screens.MyTeamScreen.61')}>
            <input id="pl-number" className="ip-input" inputMode="numeric" dir="ltr" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
          </Field>
          <Field label={tx('screens.MyTeamScreen.62')}>
            <input id="pl-year" className="ip-input" inputMode="numeric" dir="ltr" value={f.birthYear} onChange={(e) => setF({ ...f, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
          </Field>
        </div>
        <Field label={tx('screens.MyTeamScreen.63')}>
          <input id="pl-pos" className="ip-input" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} placeholder={tx('screens.MyTeamScreen.64')} />
        </Field>
        {mode === 'child' && (
          <label className="ip-declare">
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            <span>{PARENT_DECLARATION}</span>
          </label>
        )}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || !f.first.trim() || (mode === 'child' && !declared)}>
          {busy ? tx('screens.MyTeamScreen.65') : tx('screens.MyTeamScreen.66')}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** "This is my child" on the roster: the parent confirms the declaration first. */
function DeclareSheet({ player, onClose, onConfirm }: { player: Player | null; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDeclared(false);
    setError(null);
  }, [player]);
  return (
    <BottomSheet open={player !== null} onClose={onClose} title={tx('screens.MyTeamScreen.39')}>
      <div className="ip-form ip-form--sheet">
        {player && (
          <p className="ip-muted">
            {player.first_name} {player.last_name}
            {player.birth_year ? tx('screens.MyTeamScreen.67', { v0: player.birth_year }) : ''}
          </p>
        )}
        <label className="ip-declare">
          <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
          <span>{PARENT_DECLARATION}</span>
        </label>
        <Err error={error} />
        <Button
          variant="primary"
          block
          disabled={!declared || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
            } catch (e) {
              setError(joinError(e) ?? friendlyError(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {tx('screens.MyTeamScreen.20')}
        </Button>
      </div>
    </BottomSheet>
  );
}

/** Invite code + link with copy and native share. */
export function InviteShare({ code, teamName }: { code: string; teamName: string }) {
  const link = inviteLink(code);
  const text = tx('screens.MyTeamScreen.68', { v0: teamName, v1: link });


  return (
    <div className="ip-invite">
      <span className="ip-invite-label">{tx('screens.MyTeamScreen.69')}</span>
      <strong className="ip-invite-code" dir="ltr">
        {code}
      </strong>
      <input className="ip-input ip-invite-link" dir="ltr" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={tx('screens.MyTeamScreen.70')} />
      <div className="ip-btn-row">
        <a className="ip-btn ip-btn--lime ip-btn--md" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <Icon name="chat" size={20} />
          <span>{tx('screens.MyTeamScreen.71')}</span>
        </a>
        {typeof navigator !== 'undefined' && !!navigator.share && (
          <Button variant="ghost" onClick={() => void navigator.share({ title: 'iPlays', text: text }).catch(() => undefined)}>
            {tx('screens.MyTeamScreen.72')}
          </Button>
        )}
      </div>
    </div>
  );
}
