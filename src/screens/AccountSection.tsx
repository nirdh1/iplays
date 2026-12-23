/** Top of the Family tab: the signed-in account, its teams, and sign-in/out. */
import { Button, Card, ListRow, SectionHeader, Tag } from '../components/ui';
import { InitialsAvatar } from '../components/Avatar';
import { useAuth } from '../auth/AuthContext';
import { friendlyError, roleLabel, sportLabel, updateMyAccountTypes, type AccountType } from '../lib/api';
import { AccountTypePicker } from './OnboardingScreen';
import { useEffect, useState } from 'react';
import {
  joinError,
  cancelPlayerSelf,
  myFollowRequests,
  myJoinRequests,
  mySelfClaims,
  pendingSelfClaims,
  reviewPlayerSelf,
  selfApproverLabel,
  type MySelfClaim,
  type SelfClaim,
  pendingTeamClaims,
  reviewJoinRequest,
  reviewTeamClaim,
  type FollowRequest,
  type MyRequest,
  type TeamClaim,
} from '../lib/joinApi';
import { isPlatformAdmin } from '../lib/ifaApi';
import '../theme/coach.css';
import { GoogleLinkCard, PasswordCard } from '../components/PasswordSetup';
import { disablePush, enablePush, getPrefs, pushState, savePrefs, type NotificationPrefs, type PushState } from '../lib/push';
import { tx } from '../i18n';

/** Notifications: push on this device on/off, and what to get (bell and push alike). */
function NotificationsSection() {
  const [state, setState] = useState<PushState | null>(null);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void pushState().then(setState);
    getPrefs().then(setPrefs, () => setPrefs(null));
  }, []);

  async function toggle() {
    setError(null);
    try {
      setState(state === 'on' ? await disablePush() : await enablePush());
    } catch {
      setError(tx('screens.AccountSection.0'));
    }
  }

  async function change(p: NotificationPrefs) {
    setPrefs(p);
    try {
      await savePrefs(p);
    } catch {
      setError(tx('screens.AccountSection.1'));
    }
  }

  const note: Record<PushState, string> = {
    unsupported: tx('screens.AccountSection.2'),
    'not-configured': tx('screens.AccountSection.3'),
    denied: tx('screens.AccountSection.4'),
    off: tx('screens.AccountSection.5'),
    on: tx('screens.AccountSection.6'),
  };

  return (
    <section>
      <SectionHeader title={tx('screens.AccountSection.7')} icon="bell" />
      <Card>
        <div className="ip-form">
          {state && <p className="ip-muted">{note[state]}</p>}
          {(state === 'on' || state === 'off') && (
            <Button variant={state === 'on' ? 'secondary' : 'primary'} size="sm" icon="bell" onClick={() => void toggle()}>
              {state === 'on' ? tx('screens.AccountSection.8') : tx('screens.AccountSection.9')}
            </Button>
          )}
          {prefs && (
            <>
              <label className="ip-check">
                <input type="checkbox" checked={prefs.match_changes} onChange={(e) => void change({ ...prefs, match_changes: e.target.checked })} />
                <span>{tx('screens.AccountSection.10')}</span>
              </label>
              <label className="ip-check">
                <input type="checkbox" checked={prefs.match_results} onChange={(e) => void change({ ...prefs, match_results: e.target.checked })} />
                <span>{tx('screens.AccountSection.11')}</span>
              </label>
              {prefs.team_updates !== undefined && (
                <label className="ip-check">
                  <input type="checkbox" checked={prefs.team_updates} onChange={(e) => void change({ ...prefs, team_updates: e.target.checked })} />
                  <span>{tx('screens.AccountSection.12')}</span>
                </label>
              )}
            </>
          )}
          {error && <p className="ip-error">{error}</p>}
        </div>
      </Card>
    </section>
  );
}

/** Follow requests waiting for me (as the child's parent) and my own pending requests. */
/**
 * A player said "this is me" about a profile: the approver (the child's parent,
 * else team staff, else platform admin) approves here; the player sees their own
 * request waiting.
 */
export function SelfClaimsSection() {
  const [toReview, setToReview] = useState<SelfClaim[]>([]);
  const [mine, setMine] = useState<MySelfClaim[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = () =>
    Promise.all([pendingSelfClaims().catch(() => []), mySelfClaims().catch(() => [])]).then(([r, m]) => {
      setToReview(r);
      setMine(m);
    });
  useEffect(() => {
    void load();
  }, []);
  const act = (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    setError(null);
    fn()
      .then(load)
      .catch((e) => setError(joinError(e) ?? friendlyError(e)))
      .finally(() => setBusy(null));
  };

  if (!toReview.length && !mine.length) return null;
  return (
    <>
      {toReview.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.AccountSection.13', { v0: toReview.length })} icon="user" />
          <Card padded={false}>
            {toReview.map((r) => (
              <div key={r.id} className="ip-member ip-request">
                <InitialsAvatar name={r.player_name || tx('screens.AccountSection.14')} size={40} tone="lime" />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {tx('screens.AccountSection.15', { v0: r.requester || r.requester_email || tx('screens.AccountSection.57'), v1: r.player_name })}
                  </span>
                  <span className="ip-list-row-sub">
                    {[r.team_names.join(', '), r.birth_year && tx('screens.AccountSection.16', { v0: r.birth_year }), r.requester_email, r.message].filter(Boolean).join(' · ')}
                  </span>
                  <span className="ip-list-row-sub">
                    {tx('screens.AccountSection.17')}
                  </span>
                </span>
                <span className="ip-find-actions">
                  <Button variant="primary" size="sm" disabled={busy === r.id} onClick={() => act(r.id, () => reviewPlayerSelf(r.id, true))}>
                    {tx('screens.AccountSection.18')}
                  </Button>
                  <Button variant="ghost" size="sm" disabled={busy === r.id} onClick={() => act(r.id, () => reviewPlayerSelf(r.id, false))}>
                    {tx('screens.AccountSection.19')}
                  </Button>
                </span>
              </div>
            ))}
          </Card>
        </section>
      )}
      {mine.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.AccountSection.20')} icon="clock" />
          <Card padded={false}>
            {mine.map((r) => (
              <div key={r.id} className="ip-member">
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{r.player_name}</span>
                  <span className="ip-list-row-sub">
                    {r.status === 'pending' ? tx('screens.AccountSection.21', { v0: selfApproverLabel[r.approver] }) : tx('screens.AccountSection.22')}
                  </span>
                </span>
                {r.status === 'pending' ? (
                  <Button variant="ghost" size="sm" disabled={busy === r.id} onClick={() => act(r.id, () => cancelPlayerSelf(r.id))}>
                    {tx('screens.AccountSection.23')}
                  </Button>
                ) : (
                  <Tag tone="warning">{tx('screens.AccountSection.24')}</Tag>
                )}
              </div>
            ))}
          </Card>
        </section>
      )}
      {error && <p className="ip-error" role="alert">{error}</p>}
    </>
  );
}

export function RequestsSection() {
  const [follow, setFollow] = useState<FollowRequest[]>([]);
  const [mine, setMine] = useState<MyRequest[]>([]);
  const [claims, setClaims] = useState<TeamClaim[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The lists need their migrations; before them they stay empty.
  const load = () =>
    Promise.all([myFollowRequests().catch(() => []), myJoinRequests().catch(() => []), pendingTeamClaims().catch(() => [])]).then(([f, m, c]) => {
      setFollow(f);
      setMine(m.filter((r) => r.status === 'pending'));
      setClaims(c);
    });
  useEffect(() => {
    void load();
  }, []);
  const review = (id: string, ok: boolean) =>
    reviewJoinRequest(id, ok)
      .then(load)
      .catch((e) => setError(joinError(e) ?? friendlyError(e)));

  const reviewClaim = (id: string, ok: boolean) =>
    reviewTeamClaim(id, ok)
      .then(load)
      .catch((e) => setError(joinError(e) ?? friendlyError(e)));

  if (!follow.length && !mine.length && !claims.length) return null;
  return (
    <>
      {claims.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.AccountSection.25', { v0: claims.length })} icon="whistle" />
          <Card padded={false}>
            {claims.map((r) => (
              <div key={r.id} className="ip-member ip-request">
                <InitialsAvatar name={r.requester || tx('screens.AccountSection.26')} size={40} tone="navy" />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {r.requester || tx('screens.AccountSection.26')} · {r.team_name}
                  </span>
                  <span className="ip-list-row-sub">{[r.club_name, r.message].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="ip-find-actions">
                  <Button variant="primary" size="sm" onClick={() => reviewClaim(r.id, true)}>
                    {tx('screens.AccountSection.18')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => reviewClaim(r.id, false)}>
                    {tx('screens.AccountSection.19')}
                  </Button>
                </span>
              </div>
            ))}
          </Card>
          {!follow.length && error && <p className="ip-error" role="alert">{error}</p>}
        </section>
      )}
      {follow.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.AccountSection.27', { v0: follow.length })} icon="bell" />
          <Card padded={false}>
            {follow.map((r) => (
              <div key={r.id} className="ip-member ip-request">
                <InitialsAvatar name={r.requester || tx('screens.AccountSection.28')} size={40} tone="blue" />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {r.relation === 'parent' ? tx('screens.AccountSection.29', { v0: r.requester || tx('screens.AccountSection.57'), v1: r.child_name }) : tx('screens.AccountSection.30', { v0: r.requester || tx('screens.AccountSection.28'), v1: r.child_name })}
                  </span>
                  <span className="ip-list-row-sub">
                    {r.relation === 'parent' ? r.message || tx('screens.AccountSection.31') : r.message || tx('screens.AccountSection.32')}
                  </span>
                </span>
                <span className="ip-find-actions">
                  <Button variant="primary" size="sm" onClick={() => review(r.id, true)}>
                    {tx('screens.AccountSection.18')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => review(r.id, false)}>
                    {tx('screens.AccountSection.19')}
                  </Button>
                </span>
              </div>
            ))}
          </Card>
          {error && <p className="ip-error" role="alert">{error}</p>}
        </section>
      )}
      {mine.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.AccountSection.33')} icon="clock" />
          <Card padded={false}>
            {mine.map((r) => (
              <ListRow
                key={r.id}
                icon="clock"
                title={`${r.child_name} · ${r.team_name}`}
                subtitle={r.relation === 'parent' ? tx('screens.AccountSection.34') : tx('screens.AccountSection.35')}
                trailing={<Tag tone="warning">{tx('screens.AccountSection.36')}</Tag>}
                onClick={() => (window.location.hash = `t/${r.team_id}`)}
              />
            ))}
          </Card>
        </section>
      )}
    </>
  );
}

export function AccountSection() {
  const auth = useAuth();
  const [superAdmin, setSuperAdmin] = useState(false);
  useEffect(() => {
    if (auth.session) void isPlatformAdmin().then(setSuperAdmin);
  }, [auth.session]);
  const kinds: AccountType[] = auth.profile?.account_types?.length ? auth.profile.account_types : ['parent'];
  const [kindError, setKindError] = useState<string | null>(null);
  const toggleKind = (k: AccountType) => {
    const next = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k];
    if (!next.length || !auth.session) return;
    setKindError(null);
    updateMyAccountTypes(auth.session.user.id, next)
      .then(() => auth.refresh())
      .catch(() => setKindError(tx('screens.AccountSection.37')));
  };

  if (!auth.enabled) {
    return (
      <Card className="ip-account-demo">
        <Tag tone="warning">{tx('screens.AccountSection.38')}</Tag>
        <p className="ip-muted">{tx('screens.AccountSection.39')}</p>
      </Card>
    );
  }

  if (!auth.session) {
    return (
      <Card className="ip-account-demo">
        <Tag tone="warning">{tx('screens.AccountSection.38')}</Tag>
        <p className="ip-muted">{tx('screens.AccountSection.40')}</p>
        <Button variant="primary" block onClick={() => auth.setDemo(false)}>
          {tx('screens.AccountSection.41')}
        </Button>
      </Card>
    );
  }

  const name = auth.profile?.full_name || tx('screens.AccountSection.42');
  const contact = auth.profile?.phone ? `+${auth.profile.phone.replace(/^\+/, '')}` : auth.profile?.email ?? auth.session.user.email ?? '';

  return (
    <>
      <section>
        <SectionHeader title={tx('screens.AccountSection.42')} icon="user" />
        <Card>
          <div className="ip-account">
            <InitialsAvatar name={name} size={48} />
            <span className="ip-list-row-text">
              <span className="ip-list-row-title">{name}</span>
              <bdi className="ip-list-row-sub" dir="ltr">
                {contact}
              </bdi>
            </span>
            <Button variant="ghost" size="sm" onClick={() => void auth.signOut()}>
              {tx('screens.AccountSection.43')}
            </Button>
          </div>
        </Card>
      </section>
      <PasswordCard />
      <GoogleLinkCard />
      <RequestsSection />
      <SelfClaimsSection />
      <NotificationsSection />
      <section>
        <SectionHeader title={tx('screens.AccountSection.44')} icon="team" />
        <Card padded={false}>
          {auth.teams.map((t) => (
            <ListRow
              key={t.id}
              icon="team"
              iconTone={t.role === 'parent' ? 'blue' : 'navy'}
              title={t.name}
              subtitle={[t.club, sportLabel[t.sport], roleLabel[t.role]].filter(Boolean).join(' · ')}
              onClick={() => (window.location.hash = `myteam/${t.id}`)}
            />
          ))}
          <ListRow
            icon="plus"
            iconTone="lime"
            title={tx('screens.AccountSection.45')}
            subtitle={tx('screens.AccountSection.46')}
            onClick={() => (window.location.hash = 'find')}
          />
        </Card>
      </section>
      <section>
        <SectionHeader title={tx('screens.AccountSection.47')} icon="user" />
        <Card>
          <AccountTypePicker value={kinds} onToggle={toggleKind} />
          {kindError && <p className="ip-error" role="alert">{kindError}</p>}
        </Card>
      </section>
      {(kinds.includes('club') || superAdmin) && (
      <section>
        <SectionHeader title={kinds.includes('club') ? tx('screens.AccountSection.48') : tx('screens.AccountSection.49')} icon="shield" />
        <Card padded={false}>
          {kinds.includes('club') && (
          <ListRow
            icon="shield"
            iconTone="navy"
            title={tx('screens.AccountSection.50')}
            subtitle={tx('screens.AccountSection.51')}
            onClick={() => (window.location.hash = 'club')}
          />
          )}
          {superAdmin && (
            <ListRow
              icon="shield"
              iconTone="lime"
              title={tx('screens.AccountSection.52')}
              subtitle={tx('screens.AccountSection.53')}
              onClick={() => (window.location.hash = 'admin')}
            />
          )}
        </Card>
      </section>
      )}
      <section>
        <SectionHeader title={tx('screens.AccountSection.54')} icon="chat" />
        <Card padded={false}>
          <ListRow
            icon="chat"
            iconTone="lime"
            title={tx('screens.AccountSection.55')}
            subtitle={tx('screens.AccountSection.56')}
            onClick={() => (window.location.hash = 'feedback')}
          />
        </Card>
      </section>
    </>
  );
}
