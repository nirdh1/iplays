/**
 * Club sign-up (spec section 3): type a city, tick clubs, tick teams, send a
 * request. Picking a club gives no rights by itself: the club's admin (or the
 * iplays team, when the club has no admin yet) approves first. Clubs and
 * academies that are not in the list can be opened by hand.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Card, EmptyState, SectionHeader, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  cancelClubAccess,
  clubError,
  clubStatusLabel,
  CLUB_APPROVAL_NOTE,
  createClubManual,
  myClubAccessRequests,
  programKindLabel,
  requestClubAccess,
  searchClubsByCity,
  signupClubTeams,
  teamRoleLabel,
  type AccessKind,
  type CityClub,
  type ClubKind,
  type MyAccessRequest,
  type SignupTeam,
  type StaffTeamRole,
} from '../lib/clubApi';
import { FEDERATION } from '../lib/features';
import { tx } from '../i18n';

const errText = (e: unknown) => clubError(e) ?? friendlyError(e);
const staffRoles: StaffTeamRole[] = ['coach', 'assistant_coach', 'instructor', 'team_manager'];

const requestStatusLabel: Record<MyAccessRequest['status'], string> = {
  pending: tx('screens.ClubSignup.0'),
  approved: tx('screens.ClubSignup.1'),
  rejected: tx('screens.ClubSignup.2'),
  cancelled: tx('screens.ClubSignup.3'),
};

export function ClubSignup({ onCreated }: { onCreated: (clubId: string) => void }) {
  const [city, setCity] = useState('');
  const [clubs, setClubs] = useState<CityClub[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [teams, setTeams] = useState<SignupTeam[]>([]);
  const [pickedTeams, setPickedTeams] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<AccessKind>('club_admin');
  const [teamRole, setTeamRole] = useState<StaffTeamRole>('coach');
  const [roleTitle, setRoleTitle] = useState('');
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [mine, setMine] = useState<MyAccessRequest[]>([]);
  const [manual, setManual] = useState(false);

  const loadMine = () => myClubAccessRequests().then(setMine).catch(() => undefined);
  useEffect(() => {
    void loadMine();
  }, []);

  // teams of the ticked clubs
  useEffect(() => {
    const ids = [...picked];
    if (ids.length === 0) {
      setTeams([]);
      return;
    }
    let live = true;
    signupClubTeams(ids)
      .then((t) => live && setTeams(t))
      .catch((e) => live && setError(errText(e)));
    return () => {
      live = false;
    };
  }, [picked]);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (city.trim().length < 2) return;
    setError(null);
    setSent(null);
    try {
      setClubs(await searchClubsByCity(city));
      setPicked(new Set());
      setPickedTeams(new Set());
    } catch (err) {
      setError(errText(err));
    }
  };

  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  const clubById = useMemo(() => new Map((clubs ?? []).map((c) => [c.club_id, c])), [clubs]);
  const teamsByClub = useMemo(() => {
    const m = new Map<string, SignupTeam[]>();
    for (const t of teams) m.set(t.club_id, [...(m.get(t.club_id) ?? []), t]);
    return m;
  }, [teams]);

  const missingTeams = kind === 'team_staff' && [...picked].some((id) => !(teamsByClub.get(id) ?? []).some((t) => pickedTeams.has(t.team_id)));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const n = await requestClubAccess({
        clubIds: [...picked],
        teamIds: [...pickedTeams],
        kind,
        teamRole,
        roleTitle,
        message,
        phone,
      });
      setSent(n);
      setPicked(new Set());
      setPickedTeams(new Set());
      setClubs((list) => list?.map((c) => (picked.has(c.club_id) ? { ...c, my_status: 'pending' } : c)) ?? null);
      await loadMine();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const pending = mine.filter((r) => r.status === 'pending' || Date.now() - Date.parse(r.created_at) < 14 * 864e5);

  return (
    <section className="ip-stack">
      <Card>
        <form className="ip-stack ip-stack--tight" onSubmit={search}>
          <h2 className="ip-club-h2">{tx('screens.ClubSignup.4')}</h2>
          <p className="ip-muted">{tx('screens.ClubSignup.5')}</p>
          <div className="ip-club-search">
            <Field label={tx('screens.ClubSignup.6')}>
              <input className="ip-input" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} placeholder={tx('screens.ClubSignup.7')} />
            </Field>
            <Button type="submit" variant="primary" disabled={city.trim().length < 2}>
              {tx('screens.ClubSignup.8')}
            </Button>
          </div>
        </form>
      </Card>

      <Err error={error} />
      {sent !== null && (
        <p className="ip-success" role="status">
          {sent === 1 ? tx('screens.ClubSignup.9') : tx('screens.ClubSignup.10', { v0: sent })}{' '}{tx('screens.ClubSignup.11')}
        </p>
      )}

      {clubs !== null && (
        <div>
          <SectionHeader title={clubs.length ? tx('screens.ClubSignup.12', { v0: city.trim(), v1: clubs.length }) : tx('screens.ClubSignup.13')} icon="team" />
          <Card padded={false}>
            {clubs.length === 0 ? (
              <EmptyState icon="team" title={tx('screens.ClubSignup.14')} text={tx('screens.ClubSignup.15')} />
            ) : (
              clubs.map((c) => (
                <label key={c.club_id} className={`ip-club-pick${c.my_status ? ' is-disabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={picked.has(c.club_id)}
                    disabled={!!c.my_status}
                    onChange={() => setPicked((s) => toggle(s, c.club_id))}
                  />
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">{c.name}</span>
                    <span className="ip-club-tags">
                      {c.city && <span className="ip-list-row-sub">{c.city}</span>}
                      <span className="ip-list-row-sub">{c.teams}{' '}{tx('screens.ClubSignup.16')}</span>
                      {c.kind === 'academy' && <Tag tone="blue">{tx('screens.ClubSignup.17')}</Tag>}
                      {FEDERATION && c.ifa_registered && <Tag tone="navy">{tx('screens.ClubSignup.18')}</Tag>}
                      {!c.managed && <Tag tone="warning">{clubStatusLabel.catalog}</Tag>}
                      {c.my_status === 'staff' && <Tag tone="lime">{tx('screens.ClubSignup.19')}</Tag>}
                      {c.my_status === 'pending' && <Tag tone="warning">{tx('screens.ClubSignup.20')}</Tag>}
                    </span>
                  </span>
                </label>
              ))
            )}
          </Card>
        </div>
      )}

      {picked.size > 0 && (
        <Card>
          <div className="ip-stack ip-stack--tight">
            <Field label={tx('screens.ClubSignup.21')}>
              <select className="ip-input" value={kind} onChange={(e) => setKind(e.target.value as AccessKind)}>
                <option value="club_admin">{tx('screens.ClubSignup.22')}</option>
                <option value="team_staff">{tx('screens.ClubSignup.23')}</option>
              </select>
            </Field>
            {kind === 'team_staff' && (
              <Field label={tx('screens.ClubSignup.24')}>
                <select className="ip-input" value={teamRole} onChange={(e) => setTeamRole(e.target.value as StaffTeamRole)}>
                  {staffRoles.map((r) => (
                    <option key={r} value={r}>
                      {teamRoleLabel[r]}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {[...picked].map((clubId) => {
              const list = teamsByClub.get(clubId) ?? [];
              return (
                <div key={clubId}>
                  <h3 className="ip-club-h3">
                    {clubById.get(clubId)?.name} · {kind === 'team_staff' ? tx('screens.ClubSignup.25') : tx('screens.ClubSignup.26')}
                  </h3>
                  {list.length === 0 ? (
                    <p className="ip-muted">{tx('screens.ClubSignup.27')}</p>
                  ) : (
                    <div className="ip-club-teamgrid">
                      {list.map((t) => (
                        <label key={t.team_id} className="ip-club-pick ip-club-pick--small">
                          <input type="checkbox" checked={pickedTeams.has(t.team_id)} onChange={() => setPickedTeams((s) => toggle(s, t.team_id))} />
                          <span className="ip-list-row-text">
                            <span className="ip-list-row-title">{t.name}</span>
                            <span className="ip-club-tags">
                              {t.age_group && <span className="ip-list-row-sub">{t.age_group}</span>}
                              {t.program_kind && <span className="ip-list-row-sub">{programKindLabel[t.program_kind]}</span>}
                              {t.league && <span className="ip-list-row-sub">{t.league}</span>}
                              {t.has_staff && <Tag>{tx('screens.ClubSignup.28')}</Tag>}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="ip-club-grid">
              <Field label={tx('screens.ClubSignup.29')}>
                <input className="ip-input" value={roleTitle} maxLength={80} placeholder={tx('screens.ClubSignup.30')} onChange={(e) => setRoleTitle(e.target.value)} />
              </Field>
              <Field label={tx('screens.ClubSignup.31')}>
                <input className="ip-input" value={phone} maxLength={30} inputMode="tel" dir="ltr" onChange={(e) => setPhone(e.target.value)} />
              </Field>
            </div>
            <Field label={tx('screens.ClubSignup.32')}>
              <textarea className="ip-input" rows={3} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            <p className="ip-muted ip-club-hint">
              {tx('screens.ClubSignup.33')}
            </p>
            {missingTeams && <p className="ip-muted">{tx('screens.ClubSignup.34')}</p>}
            <Button variant="primary" disabled={busy || missingTeams} onClick={submit}>
              {busy ? tx('screens.ClubSignup.35') : picked.size === 1 ? tx('screens.ClubSignup.36') : tx('screens.ClubSignup.37', { v0: picked.size })}
            </Button>
          </div>
        </Card>
      )}

      {pending.length > 0 && (
        <div>
          <SectionHeader title={tx('screens.ClubSignup.38')} icon="clock" />
          <Card padded={false}>
            {pending.map((r) => (
              <div key={r.id} className="ip-club-row">
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{r.club_name}</span>
                  <span className="ip-list-row-sub">
                    {r.kind === 'club_admin' ? tx('screens.ClubSignup.39') : r.teams.map((t) => t.name).join(', ')} · {requestStatusLabel[r.status]}
                    {r.review_note ? ` · ${r.review_note}` : ''}
                  </span>
                </span>
                {r.status === 'pending' && (
                  <Button variant="ghost" size="sm" onClick={() => cancelClubAccess(r.id).then(loadMine)}>
                    {tx('screens.ClubSignup.40')}
                  </Button>
                )}
                {r.status === 'approved' && (
                  <Button variant="secondary" size="sm" onClick={() => onCreated(r.club_id)}>
                    {tx('screens.ClubSignup.41')}
                  </Button>
                )}
              </div>
            ))}
          </Card>
        </div>
      )}

      {manual ? (
        <ManualClubCard onCreated={onCreated} defaultCity={city} />
      ) : (
        <Button variant="ghost" icon="plus" onClick={() => setManual(true)}>
          {tx('screens.ClubSignup.42')}
        </Button>
      )}
    </section>
  );
}

function ManualClubCard({ onCreated, defaultCity }: { onCreated: (id: string) => void; defaultCity: string }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState(defaultCity);
  const [kind, setKind] = useState<ClubKind>('academy');
  const [ifa, setIfa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await createClubManual({ name, city, kind, ifaRegistered: ifa }));
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form className="ip-stack ip-stack--tight" onSubmit={submit}>
        <h2 className="ip-club-h2">{tx('screens.ClubSignup.43')}</h2>
        <p className="ip-muted">{tx('screens.ClubSignup.44')}</p>
        <p className="ip-notice" role="note">{CLUB_APPROVAL_NOTE}</p>
        <div className="ip-club-grid">
          <Field label={tx('screens.ClubSignup.45')}>
            <select className="ip-input" value={kind} onChange={(e) => setKind(e.target.value as ClubKind)}>
              <option value="academy">{tx('screens.ClubSignup.46')}</option>
              <option value="club">{tx('screens.ClubSignup.47')}</option>
            </select>
          </Field>
          <Field label={tx('screens.ClubSignup.48')}>
            <input className="ip-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required />
          </Field>
          <Field label={tx('screens.ClubSignup.6')}>
            <input className="ip-input" value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} required />
          </Field>
        </div>
        {FEDERATION && <label className="ip-check">
          <input type="checkbox" checked={ifa} onChange={(e) => setIfa(e.target.checked)} />
          <span>{tx('screens.ClubSignup.49')}</span>
        </label>}
        <Err error={error} />
        <Button type="submit" variant="primary" disabled={busy || !name.trim() || !city.trim()}>
          {busy ? tx('screens.ClubSignup.50') : tx('screens.ClubSignup.51')}
        </Button>
      </form>
    </Card>
  );
}
