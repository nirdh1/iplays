/**
 * First-run flow after login: your name → join a team with a code (parents)
 * or open a new team (coach / team manager) → add your child.
 * Nothing is refreshed globally until the flow finishes, so the steps stay put.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Err, Field } from '../components/form';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icon';
import { Button, Card } from '../components/ui';
import { addMyChild, claimPlayer, createTeam, friendlyError, getRoster, joinTeam, sportLabel, updateMyAccountTypes, updateMyName, type AccountType, type Player, type Sport } from '../lib/api';
import { clearPendingInvite, readFamilyInvite, readPendingInvite, useAuth } from '../auth/AuthContext';
import { pendingCoachInvite } from '../lib/coachInvite';
import { InviteShare } from './MyTeamScreen';
import { joinError, markOnboarded, PARENT_DECLARATION, setShirtNumber } from '../lib/joinApi';
import { tx } from '../i18n';

type Step = 'name' | 'choose' | 'join' | 'create' | 'created' | 'child' | 'done';

/**
 * skipTeamStep: the user opened a shared team page or the search, so only the name is asked.
 * studio: the name step also asks one role, and the account goes straight there:
 * private coach -> the coach studio, parent or player -> the family app, club -> club sign-up / management.
 */
type StudioRole = 'coach' | 'family' | 'club';
export function OnboardingScreen({ onDone, skipTeamStep = false, studio = false }: { onDone: () => void; skipTeamStep?: boolean; studio?: boolean }) {
  const { session, profile, teams, refresh, signOut } = useAuth();
  const userId = session!.user.id;
  const pending = readPendingInvite();
  const [step, setStep] = useState<Step>(!profile?.full_name ? 'name' : teams.length ? 'child' : pending ? 'join' : 'choose');
  const [name, setName] = useState(profile?.full_name ?? '');
  const [kinds, setKinds] = useState<AccountType[]>(profile?.account_types?.length ? profile.account_types : ['parent']);
  const showKinds = !studio;
  const [role, setRole] = useState<StudioRole | null>(null);
  // came from an invite or a shared link (coach, club staff, family, team page): the link decides where to go, no role question
  const [invited] = useState(() => !!pending || !!pendingCoachInvite() || !!readFamilyInvite()
    || /^#(private-coach|studio\/staff|studio\/club|fam\/|join\/|t\/|find|club)/.test(window.location.hash));
  const askRole = studio && !invited;
  const toggleKind = (k: AccountType) =>
    setKinds((cur) => (cur.includes(k) ? (cur.length > 1 ? cur.filter((x) => x !== k) : cur) : [...cur, k]));
  const [code, setCode] = useState(pending ?? '');
  const [teamId, setTeamId] = useState<string | null>(teams[0]?.id ?? null);
  const [invite, setInvite] = useState<string | null>(null);
  const [team, setTeam] = useState({ name: '', club: '', season: '2026/27', sport: 'football' as Sport });
  const [child, setChild] = useState({ first: '', last: '', number: '', position: '', birthYear: '' });
  const [declared, setDeclared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Child step: the team's roster (an imported league team already lists the
  // children), so the parent picks their child instead of adding a duplicate.
  const [roster, setRoster] = useState<Player[] | null>(null);
  const [picked, setPicked] = useState<Player | null>(null);
  useEffect(() => {
    if (step !== 'child' || !teamId) return;
    getRoster(teamId).then(setRoster).catch(() => setRoster([]));
  }, [step, teamId]);
  const mine = roster?.filter((p) => p.guardians.includes(userId)) ?? [];
  const unclaimed = roster?.filter((p) => p.guardians.length === 0) ?? [];
  const childTeam = teams.find((t) => t.id === teamId);

  async function run(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const finish = () => run(async () => {
    clearPendingInvite();
    markOnboarded();
    await refresh();
    onDone();
  });

  // No invite code: search the child or the club and send a request from there.
  const goSearch = () => {
    markOnboarded();
    window.location.hash = 'find';
    onDone();
  };

  const submitName = (e: FormEvent) => {
    e.preventDefault();
    // say what is missing instead of a button that silently does nothing
    if (name.trim().length < 2) {
      setError(tx('screens.OnboardingScreen.0'));
      document.getElementById('ob-name')?.focus();
      return;
    }
    if (askRole && !role) {
      setError(tx('screens.OnboardingScreen.1'));
      return;
    }
    run(async () => {
      await updateMyName(userId, name);
      if (askRole && role) {
        if (role !== 'coach') await updateMyAccountTypes(userId, role === 'club' ? ['club'] : ['parent']).catch(() => undefined);
        // a club is not a coach workspace: never remember 'coach' for it (the bare address would open the coach setup)
        try { if (role === 'club') localStorage.removeItem('iplays.studio.workspace'); else localStorage.setItem('iplays.studio.workspace', role); } catch { /* storage blocked */ }
        markOnboarded();
        await refresh();
        window.location.hash = role === 'coach' ? 'studio/coach' : role === 'family' ? 'studio/family' : 'club';
        onDone();
        return;
      }
      // before the account-types migration the column is missing; the choice then simply isn't saved
      if (showKinds) await updateMyAccountTypes(userId, kinds).catch(() => undefined);
      if (!kinds.includes('parent') && kinds.includes('player') && !pending) {
        // a player: find yourself in a roster and say "this is me"
        markOnboarded();
        await refresh();
        window.location.hash = 'find';
        onDone();
        return;
      }
      if (!kinds.includes('parent') && !pending) {
        // club only: no child / team step
        markOnboarded();
        await refresh();
        window.location.hash = 'club';
        onDone();
        return;
      }
      if (skipTeamStep && !teams.length && !pending) {
        await refresh();
        onDone();
        return;
      }
      setStep(teams.length ? 'child' : pending ? 'join' : 'choose');
    });
  };

  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const id = await joinTeam(code);
      clearPendingInvite();
      setTeamId(id);
      setStep('child');
    });
  };

  const submitCreate = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await createTeam(team);
      setTeamId(r.teamId);
      setInvite(r.inviteCode);
      setStep('created');
    });
  };

  const submitChild = (e: FormEvent) => {
    e.preventDefault();
    if (picked) {
      setError(null);
      setBusy(true);
      (async () => {
        try {
          await claimPlayer(picked.id);
          if (child.number) await setShirtNumber(picked.id, teamId!, Number(child.number)).catch(() => undefined);
          markOnboarded();
          await refresh();
          onDone();
        } catch (err) {
          setError(joinError(err) ?? friendlyError(err));
        } finally {
          setBusy(false);
        }
      })();
      return;
    }
    run(async () => {
      await addMyChild(teamId!, {
        first: child.first,
        last: child.last,
        number: child.number ? Number(child.number) : null,
        position: child.position,
        birthYear: child.birthYear ? Number(child.birthYear) : null,
      });
      markOnboarded();
      await refresh();
      onDone();
    });
  };

  return (
    <div className="ip-onboard">
      <header className="ip-onboard-head">
        <Logo height={30} />
        <button type="button" className="ip-link" onClick={() => void signOut()}>
          {tx('screens.OnboardingScreen.2')}
        </button>
      </header>

      {step === 'name' && (
        <form className="ip-form" onSubmit={submitName}>
          <h1>{tx('screens.OnboardingScreen.3')}</h1>
          <p className="ip-muted">{studio ? tx('screens.OnboardingScreen.4') : tx('screens.OnboardingScreen.5')}</p>
          <Field label={tx('screens.OnboardingScreen.6')}>
            <input id="ob-name" className="ip-input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={tx('screens.OnboardingScreen.7')} />
          </Field>
          {showKinds && <AccountTypePicker value={kinds} onToggle={toggleKind} />}
          {askRole && <StudioRolePicker value={role} onPick={(r) => { setRole(r); setError(null); }} />}
          <Err error={error} />
          <Button type="submit" variant="primary" block disabled={busy}>
            {tx('screens.OnboardingScreen.8')}
          </Button>
        </form>
      )}

      {step === 'choose' && (
        <div className="ip-form">
          <h1>{tx('screens.OnboardingScreen.9')}</h1>
          <p className="ip-muted">{tx('screens.OnboardingScreen.10')}</p>
          <button type="button" className="ip-choice-card" onClick={() => setStep('join')}>
            <span className="ip-icon-tile ip-icon-tile--lime ip-icon-tile--lg">
              <Icon name="family" size={26} />
            </span>
            <span>
              <strong>{tx('screens.OnboardingScreen.11')}</strong>
              <span className="ip-muted">{tx('screens.OnboardingScreen.12')}</span>
            </span>
            <Icon name="chevron" size={20} />
          </button>
          <button type="button" className="ip-choice-card" onClick={goSearch}>
            <span className="ip-icon-tile ip-icon-tile--blue ip-icon-tile--lg">
              <Icon name="eye" size={26} />
            </span>
            <span>
              <strong>{tx('screens.OnboardingScreen.13')}</strong>
              <span className="ip-muted">{tx('screens.OnboardingScreen.14')}</span>
            </span>
            <Icon name="chevron" size={20} />
          </button>
          <button type="button" className="ip-choice-card" onClick={goSearch}>
            <span className="ip-icon-tile ip-icon-tile--lime ip-icon-tile--lg">
              <Icon name="user" size={26} />
            </span>
            <span>
              <strong>{tx('screens.OnboardingScreen.15')}</strong>
              <span className="ip-muted">{tx('screens.OnboardingScreen.16')}</span>
            </span>
            <Icon name="chevron" size={20} />
          </button>
          <button type="button" className="ip-choice-card" onClick={() => setStep('create')}>
            <span className="ip-icon-tile ip-icon-tile--navy ip-icon-tile--lg">
              <Icon name="whistle" size={26} />
            </span>
            <span>
              <strong>{tx('screens.OnboardingScreen.17')}</strong>
              <span className="ip-muted">{tx('screens.OnboardingScreen.18')}</span>
            </span>
            <Icon name="chevron" size={20} />
          </button>
        </div>
      )}

      {step === 'join' && (
        <form className="ip-form" onSubmit={submitJoin}>
          <h1>{tx('screens.OnboardingScreen.19')}</h1>
          <p className="ip-muted">{tx('screens.OnboardingScreen.20')}</p>
          <Field label={tx('screens.OnboardingScreen.21')}>
            <input
              id="ob-code"
              className="ip-input ip-input--otp"
              dir="ltr"
              autoCapitalize="characters"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
              placeholder="ABC234"
            />
          </Field>
          <Err error={error} />
          <Button type="submit" variant="primary" block disabled={busy || code.length !== 6}>
            {tx('screens.OnboardingScreen.22')}
          </Button>
          {!teams.length && (
            <button type="button" className="ip-link ip-center-self" onClick={() => setStep('choose')}>
              {tx('screens.OnboardingScreen.23')}
            </button>
          )}
        </form>
      )}

      {step === 'create' && (
        <form className="ip-form" onSubmit={submitCreate}>
          <h1>{tx('screens.OnboardingScreen.24')}</h1>
          <Field label={tx('screens.OnboardingScreen.25')}>
            <input id="ob-team" className="ip-input" value={team.name} onChange={(e) => setTeam({ ...team, name: e.target.value })} placeholder={tx('screens.OnboardingScreen.26')} required />
          </Field>
          <Field label={tx('screens.OnboardingScreen.27')}>
            <input id="ob-club" className="ip-input" value={team.club} onChange={(e) => setTeam({ ...team, club: e.target.value })} placeholder={tx('screens.OnboardingScreen.28')} />
          </Field>
          <div className="ip-field-row">
            <Field label={tx('screens.OnboardingScreen.29')}>
              <select id="ob-sport" className="ip-input" value={team.sport} onChange={(e) => setTeam({ ...team, sport: e.target.value as Sport })}>
                {(Object.keys(sportLabel) as Sport[]).map((s) => (
                  <option key={s} value={s}>
                    {sportLabel[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={tx('screens.OnboardingScreen.30')}>
              <input id="ob-season" className="ip-input" dir="ltr" value={team.season} onChange={(e) => setTeam({ ...team, season: e.target.value })} />
            </Field>
          </div>
          <Err error={error} />
          <Button type="submit" variant="primary" block disabled={busy || !team.name.trim()}>
            {tx('screens.OnboardingScreen.31')}
          </Button>
          <button type="button" className="ip-link ip-center-self" onClick={() => setStep('choose')}>
            {tx('screens.OnboardingScreen.23')}
          </button>
        </form>
      )}

      {step === 'created' && invite && (
        <div className="ip-form">
          <h1>{tx('screens.OnboardingScreen.32')}</h1>
          <p className="ip-muted">{tx('screens.OnboardingScreen.33')}</p>
          <InviteShare code={invite} teamName={team.name} />
          <Button variant="primary" block onClick={() => setStep('child')}>
            {tx('screens.OnboardingScreen.34')}
          </Button>
          <Button variant="ghost" block onClick={finish} disabled={busy}>
            {tx('screens.OnboardingScreen.35')}
          </Button>
        </div>
      )}

      {step === 'child' && (
        <form className="ip-form" onSubmit={submitChild}>
          <h1>{tx('screens.OnboardingScreen.36')}</h1>
          <p className="ip-muted">
            {childTeam ? tx('screens.OnboardingScreen.37', { v0: childTeam.name }) : ''}{tx('screens.OnboardingScreen.38')}
          </p>
          {mine.length > 0 && (
            <Card>
              <p>
                <strong>{tx('screens.OnboardingScreen.39')}</strong> {mine.map((p) => `${p.first_name} ${p.last_name}`.trim()).join(', ')}
              </p>
              <Button variant="primary" block onClick={finish} disabled={busy}>
                {tx('screens.OnboardingScreen.40')}
              </Button>
            </Card>
          )}
          {unclaimed.length > 0 && (
            <Field label={tx('screens.OnboardingScreen.41')}>
              <div className="ip-pick-list">
                {unclaimed.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`ip-choice-chip ${picked?.id === p.id ? 'is-on' : ''}`}
                    aria-pressed={picked?.id === p.id}
                    onClick={() => setPicked(picked?.id === p.id ? null : p)}
                  >
                    {`${p.first_name} ${p.last_name}`.trim()}
                    {p.birth_year ? ` · ${p.birth_year}` : ''}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {picked ? (
            <Field label={tx('screens.OnboardingScreen.42')}>
              <input id="ob-child-number" className="ip-input" inputMode="numeric" dir="ltr" value={child.number} onChange={(e) => setChild({ ...child, number: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder={tx('screens.OnboardingScreen.43')} />
            </Field>
          ) : (
          <>
          {unclaimed.length > 0 && <p className="ip-footnote">{tx('screens.OnboardingScreen.44')}</p>}
          <div className="ip-field-row">
            <Field label={tx('screens.OnboardingScreen.45')}>
              <input id="ob-child-first" className="ip-input" value={child.first} onChange={(e) => setChild({ ...child, first: e.target.value })} required />
            </Field>
            <Field label={tx('screens.OnboardingScreen.46')}>
              <input id="ob-child-last" className="ip-input" value={child.last} onChange={(e) => setChild({ ...child, last: e.target.value })} />
            </Field>
          </div>
          <div className="ip-field-row">
            <Field label={tx('screens.OnboardingScreen.42')}>
              <input id="ob-child-number" className="ip-input" inputMode="numeric" dir="ltr" value={child.number} onChange={(e) => setChild({ ...child, number: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder={tx('screens.OnboardingScreen.43')} />
            </Field>
            <Field label={tx('screens.OnboardingScreen.47')}>
              <input id="ob-child-year" className="ip-input" inputMode="numeric" dir="ltr" value={child.birthYear} onChange={(e) => setChild({ ...child, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder={tx('screens.OnboardingScreen.48')} />
            </Field>
          </div>
          <Field label={tx('screens.OnboardingScreen.49')}>
            <input id="ob-child-pos" className="ip-input" value={child.position} onChange={(e) => setChild({ ...child, position: e.target.value })} placeholder={tx('screens.OnboardingScreen.43')} />
          </Field>
          </>
          )}
          <label className="ip-declare">
            <input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            <span>{PARENT_DECLARATION}</span>
          </label>
          <Err error={error} />
          <Button type="submit" variant="primary" block disabled={busy || (!picked && !child.first.trim()) || !teamId || !declared}>
            {picked ? tx('screens.OnboardingScreen.50', { v0: picked.first_name }) : tx('screens.OnboardingScreen.51')}
          </Button>
          <button type="button" className="ip-link ip-center-self" onClick={finish} disabled={busy}>
            {tx('screens.OnboardingScreen.52')}
          </button>
        </form>
      )}

      {busy && <p className="ip-footnote ip-center">{tx('screens.OnboardingScreen.53')}</p>}
      {!studio && <Card className="ip-onboard-note" padded>
        <p className="ip-footnote">
          {tx('screens.OnboardingScreen.54')}
        </p>
      </Card>}
    </div>
  );
}

/** The studio's one role choice: a private coach, a family (parent or player), or a club. */
function StudioRolePicker({ value, onPick }: { value: StudioRole | null; onPick: (r: StudioRole) => void }) {
  const opts: { id: StudioRole; title: string; sub: string }[] = [
    { id: 'coach', title: tx('screens.OnboardingScreen.55'), sub: tx('screens.OnboardingScreen.56') },
    { id: 'family', title: tx('screens.OnboardingScreen.57'), sub: tx('screens.OnboardingScreen.58') },
    { id: 'club', title: tx('screens.OnboardingScreen.59'), sub: tx('screens.OnboardingScreen.60') },
  ];
  return (
    <fieldset className="ip-kind-picker" role="radiogroup" aria-label={tx('screens.OnboardingScreen.61')}>
      <legend>{tx('screens.OnboardingScreen.62')}</legend>
      {opts.map((o) => (
        <label key={o.id} className={`ip-declare ${value === o.id ? '' : 'is-off'}`}>
          <input type="radio" name="ob-role" checked={value === o.id} onChange={() => onPick(o.id)} />
          <span>
            <strong>{o.title}</strong>
            <br />
            <span className="ip-muted">{o.sub}</span>
          </span>
        </label>
      ))}
      {value === 'club' && <p className="ip-notice" role="note">{tx('screens.OnboardingScreen.63')}</p>}
    </fieldset>
  );
}

/** "I'm here as": parent of a player, the player themselves, and / or club (multi-select, at least one). */
export function AccountTypePicker({ value, onToggle }: { value: AccountType[]; onToggle: (k: AccountType) => void }) {
  const opts: { id: AccountType; title: string; sub: string }[] = [
    { id: 'parent', title: tx('screens.OnboardingScreen.64'), sub: tx('screens.OnboardingScreen.65') },
    { id: 'player', title: tx('screens.OnboardingScreen.66'), sub: tx('screens.OnboardingScreen.67') },
    { id: 'club', title: tx('screens.OnboardingScreen.27'), sub: tx('screens.OnboardingScreen.68') },
  ];
  return (
    <fieldset className="ip-kind-picker">
      <legend>{tx('screens.OnboardingScreen.69')}</legend>
      {opts.map((o) => (
        <label key={o.id} className={`ip-declare ${value.includes(o.id) ? '' : 'is-off'}`}>
          <input type="checkbox" checked={value.includes(o.id)} onChange={() => onToggle(o.id)} />
          <span>
            <strong>{o.title}</strong>
            <br />
            <span className="ip-muted">{o.sub}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
