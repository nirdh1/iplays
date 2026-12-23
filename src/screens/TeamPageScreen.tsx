/**
 * #t/<teamId>: the page a shared team link opens. Shows the team card and the
 * names on its roster (the same data the open search shows). From here a
 * parent asks to join ("this is my child" / "my child is not on the list")
 * with a parent declaration, and a relative asks to follow a child (the
 * child's parent approves). A player finds themselves on the roster and says
 * "this is me", or brings their own profile from another team.
 * A Super Admin also gets a "פרטים" button per child: the player's full card.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { InitialsAvatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { BottomSheet } from '../components/shell';
import { Button, Card, EmptyState, SectionHeader, Tag, TeamCrest } from '../components/ui';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import { useIsPlatformAdmin } from '../lib/ifaApi';
import {
  birthYearsLabel,
  joinError,
  markOnboarded,
  myChildren,
  myJoinRequests,
  mySelfClaims,
  myTeamClaim,
  requestPlayerSelf,
  selfApproverLabel,
  requestTeamClaim,
  PARENT_DECLARATION,
  programLabel,
  requestJoin,
  requestJoinWithChild,
  teamPublic,
  teamRosterPublic,
  type MyChild,
  type MyRequest,
  type PublicTeam,
  type Relation,
  type RosterName,
  type SelfApprover,
} from '../lib/joinApi';
import { TeamLinkShare } from './TeamLinkShare';
import { IfaTeamLink } from './IfaTeamLink';
import { tx } from '../i18n';

export function TeamPageScreen({ teamId, onBack }: { teamId: string; onBack: () => void }) {
  const [team, setTeam] = useState<PublicTeam | null | undefined>(undefined);
  const [roster, setRoster] = useState<RosterName[]>([]);
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [kids, setKids] = useState<MyChild[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | { relation: Relation; player?: RosterName }>(null);
  const [sent, setSent] = useState<string | null>(null);
  const { refresh, teams, profile } = useAuth();
  const [claim, setClaim] = useState<'none' | 'pending' | 'sheet'>('none');
  const isAdmin = useIsPlatformAdmin();
  // the player themselves: "this is me" on a roster name, or moving with their own profile
  const kinds = profile?.account_types ?? [];
  const isPlayer = kinds.includes('player');
  const playerOnly = isPlayer && !kinds.includes('parent');
  const [myself, setMyself] = useState<MyChild | null>(null);
  const [hasSelf, setHasSelf] = useState(false);
  const [selfPending, setSelfPending] = useState<string[]>([]);
  const [selfSheet, setSelfSheet] = useState<RosterName | null>(null);
  const [moving, setMoving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [t, r, m] = await Promise.all([teamPublic(teamId), teamRosterPublic(teamId), myJoinRequests()]);
      setTeam(t);
      setRoster(r);
      setMine(m.filter((x) => x.team_id === teamId && x.status === 'pending'));
      const all = await myChildren().catch(() => []);
      setKids(all.filter((k) => !k.is_self && !k.team_ids.includes(teamId)));
      const me = all.find((k) => k.is_self);
      setHasSelf(!!me);
      setMyself(me && !me.team_ids.includes(teamId) ? me : null);
      setSelfPending((await mySelfClaims().catch(() => [])).filter((c) => c.status === 'pending').map((c) => c.player_id));
      const c = await myTeamClaim(teamId).catch(() => null);
      setClaim(c ? 'pending' : 'none');
    } catch (e) {
      setTeam(null);
      setError(joinError(e) ?? friendlyError(e));
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (team === undefined) return <p className="ip-muted ip-pad">{tx('screens.TeamPageScreen.0')}</p>;
  // Who approves a parent's request (the server decides; same rule for the text, user decision
  // 2026-12-23): the staff; on a team with no staff, a parent already in the team. Only the first
  // parent of a team with no staff joins right away.
  const teamHasParents = roster.some((p) => p.has_parent);
  const approverFor = (player?: RosterName): string | null =>
    team?.has_staff
      ? tx('screens.TeamPageScreen.1')
      : player?.has_parent
      ? tx('screens.TeamPageScreen.2')
      : teamHasParents
      ? tx('screens.TeamPageScreen.83')
      : null;
  // Who approves "this is me" (the server decides; this is the same rule for the text):
  // under 18 the child's parent, else the team's staff, else the platform admin.
  const selfApprover = (p: RosterName): SelfApprover => {
    const minor = !p.birth_year || new Date().getFullYear() - p.birth_year < 18;
    return minor && p.has_parent ? 'parent' : team?.has_staff ? 'staff' : 'admin';
  };
  const moveWithProfile = async () => {
    if (!team || !myself) return;
    setMoving(true);
    setError(null);
    try {
      await requestJoinWithChild(team.team_id, myself.player_id, '');
      const now = await teamPublic(team.team_id);
      if (now?.is_member && !team.is_member) await refresh();
      setSent(
        now?.is_member && !team.is_member
          ? tx('screens.TeamPageScreen.3')
          : tx('screens.TeamPageScreen.4'),
      );
      await load();
    } catch (e) {
      setError(joinError(e) ?? friendlyError(e));
    } finally {
      setMoving(false);
    }
  };
  if (team === null) {
    return (
      <div className="ip-stack">
        <BackBar onBack={onBack} />
        {error && <p className="ip-error" role="alert">{error}</p>}
        <EmptyState icon="team" title={tx('screens.TeamPageScreen.5')} text={tx('screens.TeamPageScreen.6')} />
        <Button variant="primary" icon="eye" onClick={() => (window.location.hash = 'find')}>
          {tx('screens.TeamPageScreen.7')}
        </Button>
      </div>
    );
  }

  return (
    <div className="ip-stack">
      <BackBar onBack={onBack} />
      <Card tone="navy" className="ip-team-hero">
        <div className="ip-team-hero-id">
          <TeamCrest name={team.club_name || team.name} tone="lime" size={56} />
          <div>
            <h1>{team.name}</h1>
            {team.club_name && (
              <p>
                {team.club_name} {team.club_status === 'verified' && <Tag tone="lime" icon="check">{tx('screens.TeamPageScreen.8')}</Tag>}
              </p>
            )}
            <p className="ip-on-navy-muted">
              {[birthYearsLabel(team.birth_year_from, team.birth_year_to), team.program_kind && programLabel[team.program_kind], team.season && tx('screens.TeamPageScreen.9', { v0: team.season }), tx('screens.TeamPageScreen.10', { v0: team.players })]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <IfaTeamLink teamId={team.team_id} />
          </div>
        </div>
      </Card>

      {!team.has_staff && !team.is_member && (
        <Card className="ip-find-sent">
          <Tag tone="warning" icon="clock">{tx('screens.TeamPageScreen.11')}</Tag>
          <p>
            {teamHasParents
              ? tx('screens.TeamPageScreen.84')
              : tx('screens.TeamPageScreen.85')}
          </p>
        </Card>
      )}
      {error && <p className="ip-error" role="alert">{error}</p>}
      {sent && (
        <Card className="ip-find-sent">
          <Tag tone="lime" icon="check">{(sent === tx('screens.TeamPageScreen.3') || sent === tx('screens.TeamPageScreen.49')) ? tx('screens.TeamPageScreen.13') : tx('screens.TeamPageScreen.14')}</Tag>
          <p>{sent}</p>
        </Card>
      )}

      {myself && (
        <Card className="ip-find-open">
          <p>
            <strong>{tx('screens.TeamPageScreen.15')}</strong>{' '}{tx('screens.TeamPageScreen.16')}{myself.team_names.length ? tx('screens.TeamPageScreen.17', { v0: myself.team_names.join(', ') }) : tx('screens.TeamPageScreen.18')}{tx('screens.TeamPageScreen.19')}
          </p>
          <Button variant="primary" icon="user" disabled={moving} onClick={() => void moveWithProfile()}>
            {moving ? tx('screens.TeamPageScreen.20') : tx('screens.TeamPageScreen.21')}
          </Button>
        </Card>
      )}

      {team.is_member ? (
        <Card>
          <p className="ip-muted">{tx('screens.TeamPageScreen.22')}</p>
          <div className="ip-btn-row">
            <Button variant="primary" icon="team" onClick={() => (window.location.hash = `myteam/${team.team_id}`)}>
              {tx('screens.TeamPageScreen.23')}
            </Button>
          </div>
        </Card>
      ) : (
        <>
          {mine.length > 0 && (
            <section>
              <SectionHeader title={tx('screens.TeamPageScreen.24')} icon="clock" />
              <Card padded={false}>
                {mine.map((r) => (
                  <div key={r.id} className="ip-member">
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">{r.child_name}</span>
                      <span className="ip-list-row-sub">
                        {r.relation === 'parent' ? tx('screens.TeamPageScreen.25', { v0: team.has_staff ? tx('screens.TeamPageScreen.1') : tx('screens.TeamPageScreen.83') }) : tx('screens.TeamPageScreen.26')}
                      </span>
                    </span>
                    <Tag tone="warning">{tx('screens.TeamPageScreen.27')}</Tag>
                  </div>
                ))}
              </Card>
            </section>
          )}
          <section>
            <SectionHeader title={playerOnly ? tx('screens.TeamPageScreen.28') : tx('screens.TeamPageScreen.29')} icon="user" />
            <Card padded={false}>
              {roster.length === 0 ? (
                <p className="ip-muted ip-pad">{tx('screens.TeamPageScreen.30')}</p>
              ) : (
                <ul className="ip-roster">
                  {roster.map((p) => (
                    <li key={p.player_id} className={p.linked ? 'is-mine' : ''}>
                      <InitialsAvatar name={`${p.first_name} ${p.last_name}`} size={40} tone={p.linked ? 'lime' : 'blue'} />
                      <span className="ip-list-row-text">
                        <span className="ip-list-row-title">
                          {p.first_name} {p.last_name}
                        </span>
                        <span className="ip-list-row-sub">{p.birth_year ? tx('screens.TeamPageScreen.31', { v0: p.birth_year }) : ' '}</span>
                      </span>
                      {isAdmin && (
                        <Button variant="ghost" size="sm" onClick={() => (window.location.hash = `career/${p.player_id}`)}>
                          {tx('screens.TeamPageScreen.32')}
                        </Button>
                      )}
                      {p.linked ? (
                        <Tag tone="lime">{tx('screens.TeamPageScreen.33')}</Tag>
                      ) : selfPending.includes(p.player_id) ? (
                        <Tag tone="warning">{tx('screens.TeamPageScreen.34')}</Tag>
                      ) : (
                        <span className="ip-find-actions">
                          {isPlayer && !hasSelf && (
                            <Button variant={playerOnly ? 'secondary' : 'ghost'} size="sm" onClick={() => setSelfSheet(p)}>
                              {tx('screens.TeamPageScreen.35')}
                            </Button>
                          )}
                          {!playerOnly && (
                            <Button variant="secondary" size="sm" onClick={() => setSheet({ relation: 'parent', player: p })}>
                              {tx('screens.TeamPageScreen.36')}
                            </Button>
                          )}
                          {p.has_parent && !playerOnly && (
                            <Button variant="ghost" size="sm" onClick={() => setSheet({ relation: 'family', player: p })}>
                              {tx('screens.TeamPageScreen.37')}
                            </Button>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {playerOnly ? (
              <p className="ip-footnote">
                {tx('screens.TeamPageScreen.38')}
              </p>
            ) : (
            <div className="ip-btn-row">
              <Button variant="primary" icon="plus" onClick={() => setSheet({ relation: 'parent' })}>
                {tx('screens.TeamPageScreen.39')}
              </Button>
            </div>
            )}
            <p className="ip-footnote">
              {team.has_staff
                ? tx('screens.TeamPageScreen.86')
                : tx('screens.TeamPageScreen.87')}
              {tx('screens.TeamPageScreen.42')}
            </p>
          </section>
        </>
      )}

      {!teams.some((t) => t.id === team.team_id && (t.role === 'admin' || t.role === 'coach')) && (
        <Card className="ip-find-open">
          {claim === 'pending' ? (
            <p>
              <Tag tone="warning" icon="clock">{tx('screens.TeamPageScreen.27')}</Tag>{' '}{tx('screens.TeamPageScreen.43')}
            </p>
          ) : (
            <>
              <p>
                <strong>{tx('screens.TeamPageScreen.44')}</strong>{' '}{tx('screens.TeamPageScreen.45')}
              </p>
              <Button variant="secondary" icon="whistle" onClick={() => setClaim('sheet')}>
                {tx('screens.TeamPageScreen.46')}
              </Button>
            </>
          )}
        </Card>
      )}

      <section>
        <SectionHeader title={tx('screens.TeamPageScreen.47')} icon="chat" />
        <Card>
          <TeamLinkShare teamId={team.team_id} teamName={team.name} />
        </Card>
      </section>

      <ClaimSheet
        open={claim === 'sheet'}
        teamName={team.name}
        onClose={() => setClaim('none')}
        onSend={async (message) => {
          await requestTeamClaim(team.team_id, message);
          setClaim('pending');
        }}
      />

      <SelfClaimSheet
        player={selfSheet}
        teamName={team.name}
        approver={selfSheet ? selfApprover(selfSheet) : 'staff'}
        onClose={() => setSelfSheet(null)}
        onSend={async (message) => {
          await requestPlayerSelf(selfSheet!.player_id, message);
          markOnboarded();
          await refresh();
          setSent(tx('screens.TeamPageScreen.48', { v0: selfApproverLabel[selfApprover(selfSheet!)] }));
          setSelfSheet(null);
          await load();
        }}
      />

      <RequestSheet
        open={sheet !== null}
        relation={sheet?.relation ?? 'parent'}
        player={sheet?.player}
        myKids={kids}
        approver={approverFor(sheet?.player)}
        teamName={team.name}
        onClose={() => setSheet(null)}
        onSend={async (input) => {
          if (input.existingPlayerId) await requestJoinWithChild(team.team_id, input.existingPlayerId, input.message);
          else await requestJoin({ teamId: team.team_id, playerId: sheet?.player?.player_id, relation: sheet!.relation, ...input });
          markOnboarded();
          const now = await teamPublic(team.team_id);
          if (now?.is_member && !team.is_member) await refresh();
          setSent(
            now?.is_member && !team.is_member
              ? tx('screens.TeamPageScreen.49')
              : sheet?.relation === 'family'
              ? tx('screens.TeamPageScreen.50')
              : tx('screens.TeamPageScreen.51', { v0: approverFor(sheet?.player) ?? tx('screens.TeamPageScreen.82') }),
          );
          setSheet(null);
          await load();
        }}
      />
    </div>
  );
}

function BackBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="ip-backbar">
      <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.TeamPageScreen.52')} onClick={onBack}>
        <Icon name="back" size={20} />
      </button>
      <h1>{tx('screens.TeamPageScreen.53')}</h1>
      <span />
    </div>
  );
}

export function RequestSheet({
  open,
  relation,
  player,
  myKids = [],
  approver,
  teamName,
  onClose,
  onSend,
}: {
  open: boolean;
  relation: Relation;
  player?: { first_name: string; last_name: string };
  /** The parent's children who are not in this team: one of them can join with their existing profile. */
  myKids?: MyChild[];
  /** Who approves a parent request; null = the parent is added right away. */
  approver?: string | null;
  teamName: string;
  onClose: () => void;
  onSend: (input: { first?: string; last?: string; birthYear?: number | null; message: string; declareParent: boolean; existingPlayerId?: string }) => Promise<void>;
}) {
  const [f, setF] = useState({ first: '', last: '', year: '', message: '' });
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // '' = a new child; otherwise the id of one of the parent's existing children
  const [existing, setExisting] = useState('');
  const canBring = relation === 'parent' && !player && myKids.length > 0;
  const bringing = canBring && existing !== '';
  const isNew = !player && !bringing;
  const autoJoin = relation === 'parent' && !approver;

  useEffect(() => {
    if (open) {
      setDeclared(false);
      setError(null);
      setExisting(canBring ? myKids[0].player_id : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSend({
        first: isNew ? f.first : undefined,
        last: isNew ? f.last : undefined,
        birthYear: isNew && f.year ? Number(f.year) : null,
        message: f.message,
        declareParent: relation === 'parent' && declared,
        existingPlayerId: bringing ? existing : undefined,
      });
      setF({ first: '', last: '', year: '', message: '' });
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const title = relation === 'family' ? tx('screens.TeamPageScreen.54') : isNew ? tx('screens.TeamPageScreen.55') : tx('screens.TeamPageScreen.36');
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {player && (
          <p className="ip-muted">
            {player.first_name} {player.last_name} · {teamName}
          </p>
        )}
        {canBring && (
          <Field label={tx('screens.TeamPageScreen.56')}>
            <select id="rq-child" className="ip-input" value={existing} onChange={(e) => setExisting(e.target.value)}>
              {myKids.map((k) => (
                <option key={k.player_id} value={k.player_id}>
                  {`${k.first_name} ${k.last_name}`.trim()}
                  {k.team_names.length ? tx('screens.TeamPageScreen.57', { v0: k.team_names.join(', ') }) : tx('screens.TeamPageScreen.58')}
                </option>
              ))}
              <option value="">{tx('screens.TeamPageScreen.59')}</option>
            </select>
          </Field>
        )}
        {bringing && <p className="ip-footnote">{tx('screens.TeamPageScreen.60')}</p>}
        {isNew && (
          <>
            <div className="ip-field-row">
              <Field label={tx('screens.TeamPageScreen.61')}>
                <input id="rq-first" className="ip-input" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} required />
              </Field>
              <Field label={tx('screens.TeamPageScreen.62')}>
                <input id="rq-last" className="ip-input" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} />
              </Field>
            </div>
            <Field label={tx('screens.TeamPageScreen.63')}>
              <input id="rq-year" className="ip-input" inputMode="numeric" dir="ltr" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={tx('screens.TeamPageScreen.64')} />
            </Field>
          </>
        )}
        {!autoJoin && (
          <Field label={relation === 'family' ? tx('screens.TeamPageScreen.65') : tx('screens.TeamPageScreen.66', { v0: approver })}>
            <input id="rq-msg" className="ip-input" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value.slice(0, 300) })} placeholder={relation === 'family' ? tx('screens.TeamPageScreen.67') : ''} required={relation === 'family'} />
          </Field>
        )}
        {relation === 'parent' && !bringing && (
          <label className="ip-declare">
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            <span>{PARENT_DECLARATION}</span>
          </label>
        )}
        {relation === 'parent' && (
          <p className="ip-footnote">
            {autoJoin
              ? tx('screens.TeamPageScreen.68')
              : tx('screens.TeamPageScreen.69', { v0: approver })}
          </p>
        )}
        {relation === 'family' && <p className="ip-footnote">{tx('screens.TeamPageScreen.70')}</p>}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || (relation === 'parent' && !declared && !bringing) || (isNew && !f.first.trim())}>
          {busy ? (autoJoin ? tx('screens.TeamPageScreen.71') : tx('screens.TeamPageScreen.20')) : autoJoin ? tx('screens.TeamPageScreen.72') : tx('screens.TeamPageScreen.73')}
        </Button>
      </form>
    </BottomSheet>
  );
}

/** A player: "this is me". Approved by the parent (under 18), else the team's staff. */
function SelfClaimSheet({
  player,
  teamName,
  approver,
  onClose,
  onSend,
}: {
  player: RosterName | null;
  teamName: string;
  approver: SelfApprover;
  onClose: () => void;
  onSend: (message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (player) {
      setMessage('');
      setError(null);
    }
  }, [player]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSend(message);
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={player !== null} onClose={onClose} title={tx('screens.TeamPageScreen.35')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {player && (
          <p className="ip-muted">
            {player.first_name} {player.last_name}
            {player.birth_year ? tx('screens.TeamPageScreen.74', { v0: player.birth_year }) : ''} · {teamName}
          </p>
        )}
        <p>
          {tx('screens.TeamPageScreen.75')}
        </p>
        <Field label={tx('screens.TeamPageScreen.66', { v0: selfApproverLabel[approver] })}>
          <input id="self-msg" className="ip-input" value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} placeholder={tx('screens.TeamPageScreen.76')} />
        </Field>
        <p className="ip-footnote">
          {tx('screens.TeamPageScreen.77')}{selfApproverLabel[approver]}{tx('screens.TeamPageScreen.78')}
        </p>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.TeamPageScreen.20') : tx('screens.TeamPageScreen.73')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function ClaimSheet({ open, teamName, onClose, onSend }: { open: boolean; teamName: string; onClose: () => void; onSend: (message: string) => Promise<void> }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSend(message);
      setMessage('');
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.TeamPageScreen.79')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <p className="ip-muted">{teamName}</p>
        <Field label={tx('screens.TeamPageScreen.80')}>
          <input id="claim-msg" className="ip-input" value={message} onChange={(e) => setMessage(e.target.value.slice(0, 300))} placeholder={tx('screens.TeamPageScreen.81')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.TeamPageScreen.20') : tx('screens.TeamPageScreen.73')}
        </Button>
      </form>
    </BottomSheet>
  );
}
