import { useEffect, useState, type ReactNode } from 'react';
import { ModalFrame } from '../components/ModalFrame';
import { SkipLink } from '../components/SkipLink';
import { useAuth } from '../auth/AuthContext';
import { declaredWorkspace, keepWorkspaceOnAccount, lastWorkspace, readStudioHash, rememberWorkspace, setWorkspaceUser, type Workspace } from './access';
import { CoachShell } from './coach/CoachShell';
import { FamilyShell } from './family/FamilyShell';
import { FamilyJoin } from './family/FamilyJoin';
import { AdminOverview } from './admin/AdminOverview';
import { isPlatformAdmin } from '../lib/ifaApi';
import { Flow, Loading, initialsOf } from './ui';
import { endStudioDemo, studioDemo } from '../lib/supabase';
import { myBusinesses, myChildren, myClubs, type Club } from './data';
import { ClubShell, StaffJoin } from './coach/ClubShell';
import { MyDetailsScreen } from '../screens/MyDetailsScreen';
import { FeedbackScreen } from '../screens/FeedbackScreen';
import { Logo } from '../components/Logo';
import './studio.css';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';

/**
 * iPlays Studio: one app, a workspace per role. #studio opens the last
 * workspace (or the welcome screen), #studio/coach/... and #studio/family/... open one.
 * A coach's invite link (#private-coach/join/<token>) opens the family join flow.
 */
export function StudioApp({ joinToken }: { joinToken?: string }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? '';
  // the remembered workspace belongs to this account only (set before any effect reads it)
  setWorkspaceUser(userId);
  // signed up as a club (IFA club or academy) only: the club area, not the coach or family studio
  const clubOnly = isClubOnly(profile?.account_types);
  const [route, setRoute] = useState(readStudioHash());
  // on the bare address: the welcome screen only once it is clear there is nowhere to send the account
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    const on = () => setRoute(readStudioHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    if (joinToken) return;
    if (clubOnly && !route.ws) {
      // the bare studio address of a club account goes to the club area,
      // unless the account has since opened a coaching business or added a child
      let live = true;
      void loadRoles(userId).then((r) => {
        if (!live) return;
        if (!r.business && !r.family) window.location.replace('#club');
        else { const w = r.business ? 'coach' : 'family'; rememberWorkspace(w); window.location.replace(`#studio/${w}`); }
      });
      return () => { live = false; };
    }
    if (route.ws === 'coach' || route.ws === 'family') { rememberWorkspace(route.ws); keepWorkspaceOnAccount(session, route.ws); }
    else if (route.ws === 'club') { rememberWorkspace('coach'); keepWorkspaceOnAccount(session, 'coach'); }
    else if (route.ws) return;
    else if (userId) {
      // the bare address: go where the account really is. The remembered workspace only decides
      // when the account has both a coach side and a family side, or neither yet. A coach with a
      // business is never sent to an empty family screen (or the other way round) by an old choice.
      let live = true;
      void loadRoles(userId).then((r) => {
        if (!live) return;
        // this device's last choice, else the one kept on the account (another device, a new
        // browser, a Google sign-in), else the role picked at sign-up. An account that is both a
        // coach and a parent is never asked again: with nothing known it opens the coach side,
        // which has the switch to the family side. The role question is only for an empty account.
        const last = lastWorkspace() ?? declaredWorkspace(session);
        const w: Workspace | null = r.coach && !r.family ? 'coach' : r.family && !r.coach ? 'family' : r.coach && r.family ? last ?? 'coach' : last;
        if (w !== 'coach' && w !== 'family') return setWelcome(true);
        rememberWorkspace(w);
        window.location.replace(`#studio/${w}`);
      });
      return () => { live = false; };
    }
  }, [route.ws, joinToken, userId, clubOnly]);

  if (joinToken) return <FamilyJoin token={joinToken} />;
  const page = route.ws === 'coach' ? <CoachShell tab={route.tab} param={route.param} sub={route.sub} />
    : route.ws === 'family' ? <FamilyShell tab={route.tab} param={route.param} />
    : route.ws === 'admin' ? <AdminOverview tab={route.tab} param={route.param} sub={route.sub} />
    // #studio/club/<id>/<tab>/<param>: a club where the coach is on the staff; #studio/staff/<token>: join one
    : route.ws === 'club' ? <ClubShell clubId={route.tab} tab={route.param} param={route.sub} />
    : route.ws === 'staff' ? <StaffJoin token={route.tab} />
    // own details and contact: the shared screens, in the studio's look and without the team app's frame
    : route.ws === 'me' ? <SharedPage><MyDetailsScreen studio onBack={leaveSharedPage} /></SharedPage>
    : route.ws === 'feedback' ? <SharedPage><FeedbackScreen onBack={leaveSharedPage} /></SharedPage>
    // #studio/start: the role choice itself, never redirected (the back arrow of the first-step screens)
    : route.ws === 'start' || welcome || !userId || clubOnly ? <Welcome />
    : <Flow><Loading /></Flow>;
  if (!studioDemo) return page;
  return (
    <>
      <DemoBar />
      {page}
    </>
  );
}

/** A screen shared with the team app (own details, contact), shown in the studio palette. */
function SharedPage({ children }: { children: ReactNode }) {
  return (
    <div className="st-skin" dir={textDir()}>
      <div className="ip-app" style={{ padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 16px 32px', background: 'transparent' }}>{children}</div>
    </div>
  );
}
/** Back to the studio screen the menu was opened from (or the workspace, when opened from a link). */
function leaveSharedPage() {
  if (window.history.length > 1) window.history.back();
  else window.location.hash = 'studio';
}

/** Shown on every studio screen while the demo runs: invented data, nothing saved. */
function DemoBar() {
  return (
    <div className="st-demobar" dir={textDir()} role="status">
      <SkipLink />
      <span><b>{tx('studio.StudioApp.0')}</b> · {studioDemo === 'coach' ? tx('studio.StudioApp.1') : studioDemo === 'parent' ? tx('studio.StudioApp.32') : tx('studio.StudioApp.2')}{tx('studio.StudioApp.3')}</span>
      <button type="button" onClick={endStudioDemo}>{tx('studio.StudioApp.4')}</button>
    </div>
  );
}

/** The account chose only "club" at sign-up (account_types ['club']). */
export const isClubOnly = (t: string[] | null | undefined) => !!t?.includes('club') && !t.includes('parent') && !t.includes('player');

function Welcome() {
  const pick = (w: Workspace) => {
    rememberWorkspace(w);
    window.location.hash = `studio/${w}`;
  };
  return (
    <div className="st" dir={textDir()} role="main">
      <div className="st-welcome">
        <svg className="field" viewBox="0 0 390 470" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          <g stroke="#fff" strokeOpacity="0.07" strokeWidth="2" fill="none">
            <rect x="-40" y="40" width="470" height="520" />
            <line x1="-40" y1="300" x2="430" y2="300" />
            <circle cx="195" cy="300" r="70" />
            <rect x="95" y="40" width="200" height="90" />
          </g>
          <path d="M0 0 L390 0 L390 120 L0 260z" fill="#6d3bff" opacity="0.18" />
        </svg>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, padding: 'calc(env(safe-area-inset-top, 0px) + 22px) 24px 0', maxWidth: 520, margin: '0 auto', width: '100%' }}>
          <Logo height={38} tone="white" />
        </div>
        <div className="cards" aria-hidden="true">
          <div className="st-pcard" style={{ position: 'absolute', width: 190, height: 270, top: 46, left: 30, transform: 'rotate(-8deg)', background: 'linear-gradient(160deg, #0f2a44, #0a1430)', borderColor: 'rgba(62,197,255,.35)', flexDirection: 'column', gap: 4, opacity: 0.9 }}>
            <span className="st-num" style={{ fontSize: 60, color: '#3ec5ff' }}>10</span>
            <b style={{ fontSize: 17 }}>{tx('studio.StudioApp.5')}</b>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 13, color: '#aeb6ce' }}>{tx('studio.StudioApp.6')}</span>
            <b className="st-num" style={{ fontSize: 22 }}>18/20</b>
          </div>
          <div className="st-pcard st-stripes" style={{ position: 'absolute', width: 214, height: 306, top: 28, right: 28, transform: 'rotate(5deg)', flexDirection: 'column', gap: 4, boxShadow: '0 24px 50px rgba(0,0,0,.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <span className="no">7</span>
              <span className="st-tag gold">{tx('studio.StudioApp.7')}</span>
            </div>
            <b style={{ fontSize: 20, marginTop: 6 }}>{tx('studio.StudioApp.8')}</b>
            <span style={{ flex: 1 }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: 'rgba(0,0,0,.25)', borderRadius: 12, padding: '8px 10px', display: 'grid' }}><small style={{ color: '#e6deff' }}>{tx('studio.StudioApp.9')}</small><b className="st-num" style={{ fontSize: 20 }}>3.42</b></div>
              <div style={{ background: 'rgba(0,0,0,.25)', borderRadius: 12, padding: '8px 10px', display: 'grid' }}><small style={{ color: '#e6deff' }}>{tx('studio.StudioApp.10')}</small><b className="st-num" style={{ fontSize: 20 }}>12</b></div>
            </div>
          </div>
        </div>
        <div className="copy">
          <h1>{tx('studio.StudioApp.11')}<br /><span className="accent">{tx('studio.StudioApp.12')}</span></h1>
          <p>{tx('studio.StudioApp.13')}</p>
          <span style={{ flex: 1, minHeight: 12 }} />
          <button type="button" className="st-btn big" onClick={() => pick('coach')}>{tx('studio.StudioApp.14')}</button>
          <button type="button" className="st-btn big line-dark" onClick={() => pick('family')}>{tx('studio.StudioApp.15')}</button>
        </div>
      </div>
    </div>
  );
}

/** Avatar menu shared by both shells: switch workspace, own details, sign out. The team app is not linked from here for now. */
export function WorkspaceMenu({ current, clubId, onClose }: { current: 'coach' | 'family' | 'admin' | 'club'; clubId?: string; onClose: () => void }) {
  const { signOut, session } = useAuth();
  const [admin, setAdmin] = useState(false);
  const [roles, setRoles] = useState<Roles | null>(null);
  useEffect(() => {
    if (studioDemo) return;
    let live = true;
    void isPlatformAdmin().then((a) => live && setAdmin(a)).catch(() => undefined);
    if (session?.user.id) void loadRoles(session.user.id).then((r) => live && setRoles(r));
    return () => {
      live = false;
    };
  }, [session?.user.id]);
  // each user sees the environment they chose; the other one only when the account has it too
  // (a coach who added their own child, a parent who opened a coaching business)
  const showCoach = current !== 'coach' && !!roles?.business;
  const showFamily = current !== 'family' && !!roles?.family;
  const offerCoach = current === 'family' && roles && !roles.coach;
  // a coach with no player profile yet (for example signed up as a coach by mistake): open one
  const offerFamily = current === 'coach' && roles && !roles.family;
  const clubs = (roles?.clubs ?? []).filter((c) => !(current === 'club' && c.id === clubId));
  const go = (hash: string, w?: Workspace) => {
    if (w) rememberWorkspace(w);
    onClose();
    window.location.hash = hash;
  };
  return (
    <ModalFrame label={tx('studio.StudioApp.16')} onClose={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {current === 'coach' && roles?.business && <button type="button" onClick={() => go('studio/coach/staff')}>{tx('studio.StudioApp.17')}</button>}
        {current === 'coach' && roles?.business && <button type="button" onClick={() => go('studio/coach/settings')}>{tx('studio.StudioApp.18')}</button>}
        <button type="button" onClick={() => { onClose(); void shareApp(); }}>{tx('studio.StudioApp.19')}</button>
        {showCoach && <button type="button" onClick={() => go('studio/coach', 'coach')}>{roles?.clubs.length ? tx('studio.StudioApp.20') : tx('studio.StudioApp.21')}</button>}
        {clubs.map((c) => <button key={c.id} type="button" onClick={() => go(`studio/club/${c.id}/calendar`, 'coach')}>{tx('studio.StudioApp.22')}{' '}{c.name}</button>)}
        {showFamily && <button type="button" onClick={() => go('studio/family', 'family')}>{tx('studio.StudioApp.23')}</button>}
        {admin && current !== 'admin' && <button type="button" onClick={() => go('studio/admin')}>{tx('studio.StudioApp.24')}</button>}
        <button type="button" onClick={() => go('studio/me')}>{tx('studio.StudioApp.25')}</button>
        <button type="button" onClick={() => go('studio/feedback')}>{tx('studio.StudioApp.26')}</button>
        <button type="button" onClick={() => (studioDemo ? endStudioDemo() : void signOut())}>{studioDemo ? tx('studio.StudioApp.4') : tx('studio.StudioApp.27')}</button>
        {offerFamily && <button type="button" onClick={() => go('studio/family', 'family')} style={{ color: '#7d86a6', fontSize: 14 }}>{tx('studio.StudioApp.28')}</button>}
        {offerCoach && <button type="button" onClick={() => go('studio/coach', 'coach')} style={{ color: '#7d86a6', fontSize: 14 }}>{tx('studio.StudioApp.29')}</button>}
        <button type="button" onClick={onClose} style={{ color: '#9aa3c0' }}>{tx('studio.StudioApp.30')}</button>
      </div>
    </ModalFrame>
  );
}

export const initials = initialsOf;

/** "העבר לאחר": the phone's share sheet when there is one, else WhatsApp with a short line and the link. */
export async function shareApp() {
  const url = 'https://iplays.io';
  const text = tx('studio.StudioApp.31');
  const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
  if (nav.share) {
    try { await nav.share({ title: 'iPlays', text, url }); return; }
    catch (e) { if ((e as Error)?.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
}

/** coach: a business of their own or a club staff place; business: their own; clubs: where they are on the staff. */
type Roles = { coach: boolean; business: boolean; family: boolean; clubs: Club[] };
let rolesCache: { user: string; at: number; roles: Promise<Roles> } | null = null;
/** What the account has: a coaching business, and/or children (or a player profile of their own). */
function loadRoles(userId: string): Promise<Roles> {
  if (studioDemo) return Promise.resolve({ coach: studioDemo === 'coach', business: studioDemo === 'coach', family: studioDemo !== 'coach', clubs: [] });
  if (rolesCache && rolesCache.user === userId && Date.now() - rolesCache.at < 60_000) return rolesCache.roles;
  const roles = Promise.all([
    myBusinesses(userId).then((b) => b.length > 0).catch(() => false),
    myChildren().then((k) => k.length > 0).catch(() => false),
    myClubs(),
  ]).then(([business, family, clubs]) => ({ coach: business || clubs.length > 0, business, family, clubs }));
  rolesCache = { user: userId, at: Date.now(), roles };
  return roles;
}
