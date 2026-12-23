/**
 * #find: open search for any signed-in user. Find a team by the child's birth
 * year and team / club name, a child by name (and birth year), or a club and
 * its teams. Every result leads to the team's page, where the join / follow
 * request is sent. A team that is not in the app yet can be opened by a
 * parent (no coach needed).
 * A Super Admin sees every child's full name, and a child opens the player's
 * full card (#career/<id>) instead of the team page.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { BottomSheet } from '../components/shell';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, ListRow, SectionHeader, Segmented, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError, sportLabel, type Sport } from '../lib/api';
import { useIsPlatformAdmin } from '../lib/ifaApi';
import {
  cancelJoinRequest,
  clubTeamsPublic,
  joinError,
  markOnboarded,
  myJoinRequests,
  openTeam as openNewTeam,
  PARENT_DECLARATION,
  programLabel,
  searchClubs,
  findPlayers,
  findTeams,
  teamYearLabel,
  foundBirthLabel,
  type ClubHit,
  type ClubTeamRow,
  type MyRequest,
  type FoundPlayer,
  type FoundTeam,
} from '../lib/joinApi';
import { tx } from '../i18n';

type Mode = 'team' | 'child' | 'club';
const statusLabel: Record<string, string> = { pending: tx('screens.FindScreen.0'), approved: tx('screens.FindScreen.1'), rejected: tx('screens.FindScreen.2'), cancelled: tx('screens.FindScreen.3') };

export function FindScreen({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<Mode>('team');
  const [teams, setTeams] = useState<FoundTeam[] | null>(null);
  const [opening, setOpening] = useState(false);
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [players, setPlayers] = useState<FoundPlayer[] | null>(null);
  const [clubs, setClubs] = useState<ClubHit[] | null>(null);
  const [club, setClub] = useState<ClubHit | null>(null);
  const [clubTeams, setClubTeams] = useState<ClubTeamRow[] | null>(null);
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useIsPlatformAdmin();

  const loadMine = () => myJoinRequests().then(setMine).catch(() => setMine([]));
  useEffect(() => {
    void loadMine();
  }, []);

  const by = year.length === 4 ? Number(year) : null;
  const canSearch = q.trim().length >= 2 || (mode === 'team' && by !== null);

  async function search(e?: FormEvent) {
    e?.preventDefault();
    if (!canSearch) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'team') setTeams(await findTeams(q.trim().length >= 2 ? q : '', by));
      else if (mode === 'child') setPlayers(await findPlayers(q, by));
      else {
        setClub(null);
        setClubTeams(null);
        setClubs(await searchClubs(q));
      }
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function openClub(c: ClubHit) {
    setClub(c);
    setClubTeams(null);
    try {
      setClubTeams(await clubTeamsPublic(c.club_id, by));
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    }
  }

  const openTeam = (teamId: string) => (window.location.hash = `t/${teamId}`);

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.FindScreen.4')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.FindScreen.5')}</h1>
        <span />
      </div>

      {mine.some((r) => r.status === 'pending') && (
        <section>
          <SectionHeader title={tx('screens.FindScreen.6')} icon="clock" />
          <Card padded={false}>
            {mine.map((r) => (
              <div key={r.id} className="ip-member">
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {r.child_name} · {r.team_name}
                  </span>
                  <span className="ip-list-row-sub">
                    {[r.club_name, r.relation === 'parent' ? tx('screens.FindScreen.7') : tx('screens.FindScreen.8')].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <Tag tone={r.status === 'approved' ? 'lime' : r.status === 'pending' ? 'warning' : 'neutral'}>{statusLabel[r.status]}</Tag>
                {r.status === 'pending' && (
                  <Button variant="ghost" size="sm" onClick={() => cancelJoinRequest(r.id).then(loadMine)}>
                    {tx('screens.FindScreen.9')}
                  </Button>
                )}
              </div>
            ))}
          </Card>
        </section>
      )}

      <Card>
        <form className="ip-form ip-form--sheet" onSubmit={search}>
          <Segmented
            label={tx('screens.FindScreen.10')}
            items={[
              { id: 'team', label: tx('screens.FindScreen.11') },
              { id: 'child', label: tx('screens.FindScreen.12') },
              { id: 'club', label: tx('screens.FindScreen.13') },
            ]}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
          />
          <div className="ip-field-row">
            <Field label={mode === 'team' ? tx('screens.FindScreen.14') : mode === 'child' ? tx('screens.FindScreen.15') : tx('screens.FindScreen.16')}>
              <input id="find-q" className="ip-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'team' ? tx('screens.FindScreen.17') : mode === 'child' ? tx('screens.FindScreen.18') : tx('screens.FindScreen.19')} autoFocus />
            </Field>
            <Field label={mode === 'team' ? tx('screens.FindScreen.20') : tx('screens.FindScreen.21')}>
              <input id="find-year" className="ip-input" inputMode="numeric" dir="ltr" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="2016" />
            </Field>
          </div>
          <Button type="submit" variant="primary" icon="eye" block disabled={busy || !canSearch}>
            {busy ? tx('screens.FindScreen.22') : tx('screens.FindScreen.23')}
          </Button>
        </form>
      </Card>

      {error && <p className="ip-error" role="alert">{error}</p>}

      {mode === 'team' && teams && (
        <section>
          <SectionHeader title={by ? tx('screens.FindScreen.24', { v0: teams.length, v1: by }) : tx('screens.FindScreen.25', { v0: teams.length })} icon="team" />
          {teams.length === 0 ? (
            <EmptyState icon="team" title={tx('screens.FindScreen.26')} text={tx('screens.FindScreen.27')} />
          ) : (
            <Card padded={false}>
              {teams.map((t) => (
                <ListRow
                  key={t.team_id}
                  icon="team"
                  iconTone={t.program_kind === 'academy' ? 'lime' : 'blue'}
                  title={t.name}
                  subtitle={[teamYearLabel(t), t.club_name, t.city, t.program_kind && programLabel[t.program_kind], tx('screens.FindScreen.28', { v0: t.players })]
                    .filter(Boolean)
                    .join(' · ')}
                  trailing={t.is_member ? <Tag tone="lime" icon="check">{tx('screens.FindScreen.29')}</Tag> : !t.has_staff ? <Tag tone="warning">{tx('screens.FindScreen.30')}</Tag> : undefined}
                  onClick={() => openTeam(t.team_id)}
                />
              ))}
            </Card>
          )}
          <Card className="ip-find-open">
            <p>
              <strong>{tx('screens.FindScreen.31')}</strong>{' '}{tx('screens.FindScreen.32')}
            </p>
            <Button variant="secondary" icon="plus" onClick={() => setOpening(true)}>
              {tx('screens.FindScreen.33')}
            </Button>
          </Card>
        </section>
      )}

      {mode === 'child' && players && (
        <section>
          <SectionHeader title={players.length >= 50 ? tx('screens.FindScreen.34') : tx('screens.FindScreen.35', { v0: players.length })} icon="user" />
          {players.length === 0 ? (
            <EmptyState icon="user" title={tx('screens.FindScreen.36')} text={tx('screens.FindScreen.37')} />
          ) : (
            <>
              {players.some((p) => p.same_name > 1) && (
                <p className="ip-muted ip-pad">{tx('screens.FindScreen.38')}</p>
              )}
              <Card padded={false}>
                {players.map((p) => (
                  <ListRow
                    key={`${p.player_id}-${p.team_id}`}
                    icon="user"
                    title={`${p.first_name} ${p.last_name}`.trim()}
                    subtitle={[p.team_name, foundBirthLabel(p), p.club_name, p.program_kind && programLabel[p.program_kind]].filter(Boolean).join(' · ')}
                    trailing={
                      p.same_name > 1 ? <Tag tone="warning">{tx('screens.FindScreen.39', { v0: p.same_name })}</Tag> : isAdmin ? <Tag tone="lime">{tx('screens.FindScreen.40')}</Tag> : undefined
                    }
                    onClick={() => (isAdmin ? (window.location.hash = `career/${p.player_id}`) : openTeam(p.team_id))}
                  />
                ))}
              </Card>
              {players.some((p) => p.name_hidden) && (
                <p className="ip-muted ip-pad">{tx('screens.FindScreen.41')}</p>
              )}
            </>
          )}
        </section>
      )}

      {mode === 'club' && clubs && !club && (
        <section>
          <SectionHeader title={tx('screens.FindScreen.42', { v0: clubs.length })} icon="shield" />
          {clubs.length === 0 ? (
            <EmptyState icon="shield" title={tx('screens.FindScreen.43')} text={tx('screens.FindScreen.44')} />
          ) : (
            <Card padded={false}>
              {clubs.map((c) => (
                <ListRow
                  key={c.club_id}
                  icon="shield"
                  iconTone="navy"
                  title={c.name}
                  subtitle={[c.city, tx('screens.FindScreen.45', { v0: c.teams })].filter(Boolean).join(' · ')}
                  trailing={c.status === 'verified' ? <Tag tone="lime" icon="check">{tx('screens.FindScreen.46')}</Tag> : undefined}
                  onClick={() => void openClub(c)}
                />
              ))}
            </Card>
          )}
        </section>
      )}

      {mode === 'club' && club && (
        <section>
          <SectionHeader title={by ? tx('screens.FindScreen.47', { v0: club.name, v1: by }) : club.name} icon="team" action={tx('screens.FindScreen.48')} onAction={() => setClub(null)} />
          {clubTeams === null ? (
            <p className="ip-muted ip-pad">{tx('screens.FindScreen.49')}</p>
          ) : clubTeams.length === 0 ? (
            <EmptyState icon="team" title={tx('screens.FindScreen.50')} text={by ? tx('screens.FindScreen.51') : tx('screens.FindScreen.52')} />
          ) : (
            <Card padded={false}>
              {clubTeams.map((t) => (
                <ListRow
                  key={t.team_id}
                  icon="team"
                  iconTone={t.program_kind === 'academy' ? 'lime' : 'blue'}
                  title={t.name}
                  subtitle={[t.program_name || (t.program_kind && programLabel[t.program_kind]), t.season, tx('screens.FindScreen.28', { v0: t.players })].filter(Boolean).join(' · ')}
                  onClick={() => openTeam(t.team_id)}
                />
              ))}
            </Card>
          )}
        </section>
      )}

      <OpenTeamSheet open={opening} defaultName={q.trim()} defaultYear={year} onClose={() => setOpening(false)} />

      <p className="ip-footnote">{tx('screens.FindScreen.53')}</p>
    </div>
  );
}

/** A parent opens a team that is not in the app yet, with their child. */
function OpenTeamSheet({ open, defaultName, defaultYear, onClose }: { open: boolean; defaultName: string; defaultYear: string; onClose: () => void }) {
  const { refresh } = useAuth();
  const [f, setF] = useState({ name: '', club: '', sport: 'football' as Sport, year: '', first: '', last: '' });
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setF((x) => ({ ...x, name: x.name || defaultName, year: x.year || defaultYear }));
      setDeclared(false);
      setError(null);
    }
  }, [open, defaultName, defaultYear]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const teamId = await openNewTeam({
        name: f.name,
        club: f.club,
        sport: f.sport,
        birthYear: Number(f.year),
        childFirst: f.first,
        childLast: f.last,
        declareParent: declared,
      });
      markOnboarded();
      await refresh();
      window.location.hash = `myteam/${teamId}`;
    } catch (err) {
      setError(joinError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const ready = f.name.trim().length >= 2 && f.year.length === 4 && f.first.trim() && declared;
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.FindScreen.33')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.FindScreen.54')}>
          <input id="ot-name" className="ip-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.slice(0, 60) })} placeholder={tx('screens.FindScreen.55')} required />
        </Field>
        <Field label={tx('screens.FindScreen.13')}>
          <input id="ot-club" className="ip-input" value={f.club} onChange={(e) => setF({ ...f, club: e.target.value.slice(0, 60) })} placeholder={tx('screens.FindScreen.56')} />
        </Field>
        <div className="ip-field-row">
          <Field label={tx('screens.FindScreen.57')}>
            <select id="ot-sport" className="ip-input" value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value as Sport })}>
              {(Object.keys(sportLabel) as Sport[]).map((s) => (
                <option key={s} value={s}>
                  {sportLabel[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx('screens.FindScreen.21')}>
            <input id="ot-year" className="ip-input" inputMode="numeric" dir="ltr" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="2016" required />
          </Field>
        </div>
        <p className="ip-muted">{tx('screens.FindScreen.58')}</p>
        <div className="ip-field-row">
          <Field label={tx('screens.FindScreen.59')}>
            <input id="ot-first" className="ip-input" value={f.first} onChange={(e) => setF({ ...f, first: e.target.value.slice(0, 40) })} required />
          </Field>
          <Field label={tx('screens.FindScreen.60')}>
            <input id="ot-last" className="ip-input" value={f.last} onChange={(e) => setF({ ...f, last: e.target.value.slice(0, 40) })} />
          </Field>
        </div>
        <label className="ip-declare">
          <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
          <span>{PARENT_DECLARATION}</span>
        </label>
        <p className="ip-footnote">{tx('screens.FindScreen.61')}</p>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || !ready}>
          {busy ? tx('screens.FindScreen.62') : tx('screens.FindScreen.63')}
        </Button>
      </form>
    </BottomSheet>
  );
}
