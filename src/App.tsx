import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { SkipLink } from './components/SkipLink';
import { AppHeader, BottomNav, ChildSwitcherSheet, type TabId } from './components/shell';
import { NotificationsSheet, useUnread } from './components/NotificationsSheet';
import { children, parent } from './data/demo';
import { HomeScreen } from './screens/HomeScreen';
import { CareerScreen } from './screens/CareerScreen';
import { CalendarScreen, FamilyScreen } from './screens/OtherScreens';
import { TeamScreen } from './screens/TeamScreen';
import { MatchCenterScreen } from './screens/MatchCenterScreen';
import { BrandScreen } from './screens/BrandScreen';
import { AuthScreen, ResetPasswordScreen } from './screens/AuthScreen';
import { LandingPage } from './screens/LandingPage';
import { rememberedEmail } from './auth/remember';
import { isNativeApp } from './lib/native';
import { GoogleFinishSignup } from './screens/GoogleFinishSignup';
import { needsGoogleSignupFinish } from './auth/google';
import { LegalPage, legalHash } from './screens/LegalPage';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { MyTeamScreen } from './screens/MyTeamScreen';
import { ClubScreen } from './screens/ClubScreen';
import { ClubRequestsScreen } from './screens/ClubRequestsScreen';
import { DemoCoachScreen, TeamCoachScreen } from './screens/CoachScreen';
import { FindScreen } from './screens/FindScreen';
import { IfaAdminScreen } from './screens/IfaAdminScreen';
import { AdminPanelScreen } from './screens/AdminPanelScreen';
import { AdminGuardiansScreen } from './screens/AdminGuardiansScreen';
import { FeedbackScreen } from './screens/FeedbackScreen';
import { AdminFeedbackScreen } from './screens/AdminFeedbackScreen';
import { AdminMetricsScreen } from './screens/AdminMetricsScreen';
import { startPresence } from './lib/adminMetrics';
import { MyDetailsScreen } from './screens/MyDetailsScreen';
import { UserMenuSheet } from './components/UserMenuSheet';
import { rememberPage } from './lib/feedbackApi';
import { MatchesScreen } from './screens/MatchesScreen';
import { TeamPageScreen } from './screens/TeamPageScreen';
import { RealCareerScreen } from './screens/RealCareerScreen';
import { FundScreen } from './screens/FundScreen';
import { CostsScreen } from './screens/CostsScreen';
import { PayScreen } from './screens/PayScreen';
import { RealCalendarScreen, RealChildPill, RealFamilyScreen, RealHomeScreen, RealTeamsScreen, SignInPill } from './screens/RealScreens';
import { wasOnboarded } from './lib/joinApi';
import { Logo } from './components/Logo';
import { Icon } from './components/Icon';
import { clearPendingInvite, readFamilyInvite, readPendingInvite, saveFamilyInvite, savePendingInvite, saveStaffInvite, takeStaffInvite, useAuth } from './auth/AuthContext';
import { acceptClubInvite, clubError } from './lib/clubApi';
import { friendlyError, joinTeam } from './lib/api';
import { backendHost, isOsHash, v2Enabled, v2OffReason } from './os/env';
import { useOsAccess } from './os/useOsAccess';
import { PrivateCoachScreen } from './screens/PrivateCoachScreen';
import { PrivateCoachJoin } from './screens/PrivateCoachJoin';
import { PrivateCoachParent } from './screens/PrivateCoachParent';
import { isStudioHash, STUDIO_OPEN, useStudioAccess } from './studio/access';
import { AdminPendingBanner } from './components/AdminPendingBanner';
import { InboxToast } from './components/InboxToast';
import { coachInviteFromHash, markCoachInviteLogin, pendingCoachInvite, savePendingCoachInvite, takeCoachInviteReturn } from './lib/coachInvite';
import { studioDemo } from './lib/supabase';
import { FEDERATION } from './lib/features';
import { tx } from './i18n';

// Club OS is a separate chunk: V1 users (everyone outside the pilot) never download it.
const OsApp = lazy(() => import('./os/OsApp').then((m) => ({ default: m.OsApp })));
const StudioApp = lazy(() => import('./studio/StudioApp').then((m) => ({ default: m.StudioApp })));
const InviteLanding = lazy(() => import('./studio/family/InviteLanding').then((m) => ({ default: m.InviteLanding })));
/** The coach invite in the address bar. The demo ignores invites: it always opens its own screens. */
const inviteInHash = () => (studioDemo ? '' : coachInviteFromHash(window.location.hash) ?? '');

type Route = TabId | 'brand' | 'match' | 'myteam' | 'coach' | 'club' | 'clubrequests' | 'find' | 't' | 'matches' | 'ifa' | 'admin' | 'adminparents' | 'fund' | 'costs' | 'pay' | 'feedback' | 'adminfeedback' | 'me' | 'adminmetrics';
const routes: Route[] = ['home', 'team', 'calendar', 'career', 'family', 'brand', 'match', 'myteam', 'coach', 'club', 'clubrequests', 'find', 't', 'matches', 'ifa', 'admin', 'adminparents', 'fund', 'costs', 'pay', 'feedback', 'adminfeedback', 'me', 'adminmetrics'];
/** Routes a signed-in user can open before belonging to any team (search, shared team page). */
const openRoutes: Route[] = ['find', 't', 'feedback', 'me'];

function readHash(): { route: Route; child?: string; param?: string; sub?: string } {
  const [r, c, sub] = window.location.hash.replace('#', '').split('/');
  return { route: (routes as string[]).includes(r) ? (r as Route) : 'home', child: c, param: c, sub };
}

// Invite links look like #join/ABC234: keep the code and continue to the app.
function captureInviteFromHash() {
  const m = window.location.hash.match(/^#join\/([A-Za-z0-9]{6})$/);
  if (m) {
    savePendingInvite(m[1]);
    history.replaceState(null, '', '#home');
  }
  // Club staff invites: #staff/ABCD2345
  const s = window.location.hash.match(/^#staff\/([A-Za-z0-9]{8})$/);
  if (s) {
    saveStaffInvite(s[1]);
    history.replaceState(null, '', '#club');
  }
  // Family invites (second parent, grandparents): #fam/ABCDE23456
  // Private-coach invites: #private-coach/join/<uuid>. Kept on the device so the
  // invite survives the email login link; the hash stays so this tab continues.
  // Never in the demo tab: the demo must not touch the real account's invite.
  const coach = studioDemo ? null : coachInviteFromHash(window.location.hash);
  if (coach) savePendingCoachInvite(coach);
  const f = window.location.hash.match(/^#fam\/([A-Za-z0-9]{10})$/);
  if (f) {
    saveFamilyInvite(f[1]);
    history.replaceState(null, '', '#family');
  }
}
captureInviteFromHash();

/** A signed-in user without a team can ask to see the sample data; kept until they join a real team. */
const SAMPLE_KEY = 'iplays.sampleView';
function readSample(): boolean {
  try {
    return localStorage.getItem(SAMPLE_KEY) === '1';
  } catch {
    return false;
  }
}
function writeSample(on: boolean) {
  try {
    if (on) localStorage.setItem(SAMPLE_KEY, '1');
    else localStorage.removeItem(SAMPLE_KEY);
  } catch {
    /* storage unavailable: the choice lasts for this visit only */
  }
}

/**
 * Gate: with a backend configured, users sign in and finish onboarding first
 * (unless they chose to browse the demo). Without one, the demo app opens directly.
 */
const CoachPage = lazy(() => import('./studio/public/CoachPage').then((m) => ({ default: m.CoachPage })));
const publicSlug = () => window.location.hash.match(/^#c\/([A-Za-z0-9-]{3,40})$/)?.[1]?.toLowerCase() ?? '';

/**
 * A coach's public page (#c/<slug>) opens for anyone, signed in or not, outside the app's own
 * screens. Every other address goes to the app.
 */
export function App() {
  const [slug, setSlug] = useState(publicSlug);
  useEffect(() => {
    const on = () => setSlug(publicSlug());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [legal, setLegal] = useState(legalHash);
  useEffect(() => {
    const on = () => setLegal(legalHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // terms of use and privacy policy: open for anyone, signed in or not
  if (legal) return <LegalPage kind={legal} />;
  if (slug)
    return (
      <Suspense fallback={<div className="ip-splash" aria-busy="true"><Logo height={48} /></div>}>
        <CoachPage slug={slug} />
      </Suspense>
    );
  return <AppGate />;
}

function AppGate() {
  const auth = useAuth();
  const [onboarding, setOnboarding] = useState(false);
  const [hashRoute, setHashRoute] = useState(readHash().route);
  const [osRoute, setOsRoute] = useState(isOsHash());
  const [privateCoachRoute, setPrivateCoachRoute] = useState(!studioDemo && window.location.hash.startsWith('#private-coach'));
  const [coachParent, setCoachParent] = useState(window.location.hash === '#private-coach/parent');
  const [coachInvite, setCoachInvite] = useState(inviteInHash);
  useEffect(() => {
    const onHash = () => {
      setHashRoute(readHash().route);
      setOsRoute(isOsHash());
      setPrivateCoachRoute(!studioDemo && window.location.hash.startsWith('#private-coach'));
      setCoachParent(window.location.hash === '#private-coach/parent');
      setCoachInvite(inviteInHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  // Sign-up is once: a name, then (only the first time) a team step. Someone
  // who opened a shared team page or the search, or already sent a request,
  // is not sent back to the team step.
  // A family invite link (#fam/...) is accepted on the Family tab, so it skips the team step too.
  const openRoute = privateCoachRoute || isStudioHash(window.location.hash) || openRoutes.includes(hashRoute) || !!readFamilyInvite();
  // Only decide once the profile and teams have loaded: while loading they are
  // empty, and deciding then sent returning users back into onboarding.
  const ready = !!auth.session && !auth.loading;
  const needsName = ready && !auth.profile?.full_name;
  // With the studio open to everyone there is no team step: new coaches and families start in the studio.
  const needsTeam = ready && auth.teams.length === 0 && !openRoute && !wasOnboarded() && !STUDIO_OPEN;
  const needsOnboarding = needsName || needsTeam;

  useEffect(() => {
    if (needsOnboarding) setOnboarding(true);
  }, [needsOnboarding]);

  // Signed in from the home page's #login / #signup: continue from the bare address, so the usual
  // landing (studio, Club OS, the team app) takes over.
  const signedIn = !!auth.session;
  useEffect(() => {
    if (signedIn && (window.location.hash === '#login' || window.location.hash === '#signup')) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  }, [signedIn]);

  // Staging builds with Club OS on: a signed-in user who lands on the bare
  // address (e.g. right after the email login link) opens Club OS. Once per load,
  // so "חזרה ל-iPlays הרגיל" still works. Production builds never get here.
  const osAccess = useOsAccess(auth.session?.user.id);
  const osLanded = useRef(false);
  useEffect(() => {
    if (!v2Enabled || !ready || osLanded.current) return;
    osLanded.current = true;
    const h = window.location.hash;
    if (h === '' || h === '#') window.location.replace('#os/home');
  }, [ready]);

  // iPlays Studio (new coach / family shells): pilot accounts land there from
  // the bare address. The team app is disconnected from the studio for now, so a
  // remembered 'team' choice no longer keeps them there.
  const studioAccess = useStudioAccess(auth.session?.user.id);
  const [studioRoute, setStudioRoute] = useState(isStudioHash(window.location.hash));
  useEffect(() => {
    const on = () => setStudioRoute(isStudioHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const studioLanded = useRef(false);
  useEffect(() => {
    if (studioAccess !== 'yes' || studioLanded.current) return;
    studioLanded.current = true;
    const h = window.location.hash;
    if (h === '' || h === '#' || h === '#home') window.location.replace('#studio');
  }, [studioAccess]);

  // Signed-in users who open another team's invite link join it directly.
  const [joinError, setJoinError] = useState<string | null>(null);
  useEffect(() => {
    const code = readPendingInvite();
    if (!auth.session || needsOnboarding || !code) return;
    clearPendingInvite();
    joinTeam(code)
      .then((teamId) => auth.refresh().then(() => (window.location.hash = `myteam/${teamId}`)))
      .catch((e) => setJoinError(friendlyError(e)));
  }, [auth, needsOnboarding]);

  // Club staff invite: accept right after sign-in (before team onboarding).
  useEffect(() => {
    if (!auth.session) return;
    const code = takeStaffInvite();
    if (!code) return;
    acceptClubInvite(code)
      .then((clubId) => auth.refresh().then(() => {
        setOnboarding(false);
        window.location.hash = `club/${clubId}`;
      }))
      .catch((e) => setJoinError(clubError(e) ?? friendlyError(e)));
  }, [auth]);

  // Back from the email or Google sign-in (it opens the bare address, often in a new tab): return
  // to the invite whose "continue" started this sign-in. Once, and never in the demo.
  useEffect(() => {
    if (!ready || studioDemo) return;
    const t = takeCoachInviteReturn(window.location.hash);
    if (t) window.location.hash = `private-coach/join/${t}`;
  }, [ready]);

  if (auth.enabled && !auth.demo) {
    if (auth.loading) {
      return (
        <div className="ip-splash" aria-busy="true">
          <Logo height={48} />
        </div>
      );
    }
    if (!auth.session) return <SignedOutEntry coachInvite={coachInvite} />;
    // opened from a password-reset link or code: set the new password first
    if (auth.recovery) return <ResetPasswordScreen />;
    // new account from "Sign up with Google": the sign-up questions (role, phone, terms) once
    if (needsGoogleSignupFinish(auth.session.user)) return <GoogleFinishSignup />;
    if (privateCoachRoute && coachInvite && !needsName && studioAccess === 'checking') {
      return (
        <div className="ip-splash" aria-busy="true">
          <Logo height={48} />
        </div>
      );
    }
    if (privateCoachRoute && coachInvite && !needsName && studioAccess === 'yes') {
      return (
        <Suspense fallback={<div className="ip-splash" aria-busy="true"><Logo height={48} /></div>}>
          <StudioApp key={auth.session.user.id + coachInvite} joinToken={coachInvite} />
        </Suspense>
      );
    }
    if (privateCoachRoute && !needsName) return coachInvite ? <PrivateCoachJoin key={auth.session.user.id + coachInvite} token={coachInvite} /> : coachParent ? <PrivateCoachParent key={auth.session.user.id} /> : <PrivateCoachScreen key={auth.session.user.id} />;
    if (studioRoute && studioAccess === 'checking') {
      return (
        <div className="ip-splash" aria-busy="true">
          <Logo height={48} />
        </div>
      );
    }
    if (studioRoute && studioAccess === 'yes' && !needsName) {
      return (
        <Suspense fallback={<div className="ip-splash" aria-busy="true"><Logo height={48} /></div>}>
          <StudioApp />
        </Suspense>
      );
    }
    // iPlays 2.0 Club OS: Staging builds with the flag on, or Production pilot accounts.
    if (osRoute && osAccess === 'yes') {
      return (
        <Suspense fallback={<div className="ip-splash" aria-busy="true"><Logo height={48} /></div>}>
          <OsApp />
        </Suspense>
      );
    }
    if (osRoute && osAccess === 'checking') {
      return (
        <div className="ip-splash" aria-busy="true">
          <Logo height={48} />
        </div>
      );
    }
    if (osRoute) return <OsOffNotice />;
    if (needsOnboarding || onboarding) {
      return (
        <div className={STUDIO_OPEN ? 'ip-app st-skin' : 'ip-app'}>
          <OnboardingScreen skipTeamStep={openRoute || STUDIO_OPEN} studio={STUDIO_OPEN} onDone={() => setOnboarding(false)} />
        </div>
      );
    }
  }
  return (
    <>
      {osAccess === 'yes' && auth.session && (
        <a className="ip-os-entry" href="#os/home">
          Club OS
        </a>
      )}
      <MainApp joinError={joinError} />
    </>
  );
}

/**
 * Signed out: the marketing home page at the bare address, the sign-in screen everywhere else.
 * Deep links (#studio/..., #myteam/...), invites, the installed app and a returning user (their email
 * is remembered on this device) go straight to sign-in, as before. #login and #signup open it from the
 * home page.
 */
const LANDING_HASHES = ['', '#', '#home', '#welcome'];
function SignedOutEntry({ coachInvite }: { coachInvite: string }) {
  const [hash, setHash] = useState(window.location.hash);
  // Signed out on a coach's invite: the invite shows first; sign-in only after "continue".
  const [inviteLogin, setInviteLogin] = useState<{ token: string; coach: string } | null>(null);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const invited = !!readPendingInvite() || !!pendingCoachInvite() || !!readFamilyInvite();
  // a sign-in error coming back from an email link or Google is shown on the sign-in screen
  const { linkError } = useAuth();
  const landing = LANDING_HASHES.includes(hash) && !invited && !linkError && !isNativeApp() && !rememberedEmail();
  if (coachInvite && inviteLogin?.token === coachInvite)
    return <AuthScreen startMode={rememberedEmail() ? 'login' : 'signup'} coachInvite={{ coach: inviteLogin.coach, onBack: () => setInviteLogin(null) }} />;
  if (coachInvite)
    return (
      <Suspense fallback={<div className="ip-splash" aria-busy="true"><Logo height={48} /></div>}>
        <InviteLanding
          token={coachInvite}
          onContinue={(coach) => {
            markCoachInviteLogin(coachInvite);
            setInviteLogin({ token: coachInvite, coach });
          }}
        />
      </Suspense>
    );
  if (landing) return <LandingPage />;
  return <AuthScreen key={hash === '#signup' ? 'signup' : 'login'} startMode={hash === '#signup' ? 'signup' : 'login'} />;
}

/** #os in a build where Club OS is off: say why instead of silently showing V1. */
function OsOffNotice() {
  return (
    <div className="ip-app" style={{ padding: 24 }}>
      <h1 style={{ fontSize: 20 }}>{tx('App.0')}</h1>
      <p>{v2OffReason()}</p>
      {backendHost && <p style={{ opacity: 0.7, fontSize: 13 }}>{tx('App.1')}{' '}{backendHost}</p>}
      <a href="#home">{tx('App.2')}</a>
    </div>
  );
}

function MainApp({ joinError }: { joinError: string | null }) {
  const auth = useAuth();
  const initial = readHash();
  const [route, setRoute] = useState<Route>(initial.route);
  const [param, setParam] = useState(initial.param);
  const [sub, setSub] = useState(initial.sub);
  const [childId, setChildId] = useState(children.some((c) => c.id === initial.child) ? initial.child! : children[0].id);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const closeBell = useCallback(() => setBellOpen(false), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [sample, setSampleState] = useState(readSample);
  const setSample = useCallback((on: boolean) => {
    writeSample(on);
    setSampleState(on);
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (auth.teams.length > 0 && readSample()) setSample(false);
  }, [auth.teams.length, setSample]);
  const child = children.find((c) => c.id === childId) ?? children[0];

  useEffect(() => {
    rememberPage(window.location.hash);
    const onHash = () => {
      rememberPage(window.location.hash);
      const h = readHash();
      setRoute(h.route);
      setParam(h.param);
      setSub(h.sub);
      if (h.child && children.some((c) => c.id === h.child)) setChildId(h.child);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback(
    (r: Route) => {
      window.location.hash = `${r}/${childId}`;
      window.scrollTo({ top: 0 });
    },
    [childId],
  );

  const selectChild = (id: string) => {
    setChildId(id);
    history.replaceState(null, '', `#${route}/${id}`);
  };

  const openSwitcher = () => setSwitcherOpen(true);
  const signedIn = !!auth.session;
  // Activity for the Super Admin metrics: a heartbeat while the app is open.
  const userId = auth.session?.user.id;
  useEffect(() => (userId && !auth.demo ? startPresence() : undefined), [userId, auth.demo]);
  const hasTeam = auth.teams.length > 0;
  // Signed-in users see only their own data. The sample data shows when not
  // signed in (demo from the login screen, or no backend), or when a user
  // without a team asked for it; joining a real team ends it.
  const demoMode = !signedIn || (!hasTeam && sample);
  const { unread, refresh: refreshUnread } = useUnread(!demoMode);
  const closeSwitcher = useCallback(() => setSwitcherOpen(false), []);

  if (route === 'brand') {
    return (
      <div className="ip-app">
        <main className="ip-main ip-main--plain">
          <BrandScreen onClose={() => go('home')} />
        </main>
      </div>
    );
  }

  const parentName = signedIn && auth.profile?.full_name ? auth.profile.full_name : `${parent.firstName} ${parent.lastName}`;
  // #coach/<teamId> opens a real team's board; #coach/<childId> opens the demo one.
  const coachTeam = route === 'coach' && signedIn ? auth.teams.find((t) => t.id === param) : undefined;
  const back = (fallback: Route) => (history.length > 1 ? history.back() : go(fallback));

  // every screen wears the Pro Night skin like the studio (user 2026-12-09: "the screen must be the same colour")
  const proSkin = STUDIO_OPEN;
  return (
    <div className={proSkin ? 'ip-app st-skin' : 'ip-app'}>
      <SkipLink />
      <AppHeader
        parentName={parentName}
        unread={demoMode ? parent.unread : unread}
        child={demoMode ? child : undefined}
        slot={!signedIn && auth.enabled ? <SignInPill onClick={() => auth.setDemo(false)} /> : !demoMode ? <RealChildPill /> : undefined}
        onOpenSwitcher={openSwitcher}
        onOpenBell={() => setBellOpen(true)}
        onOpenMenu={() => setMenuOpen(true)}
      />
      <main className="ip-main" id="main-content">
        <AdminPendingBanner />
        {!demoMode && <InboxToast />}
        {joinError && (
          <p className="ip-error" role="alert">
            {joinError}
          </p>
        )}
        {signedIn && demoMode && (
          <button type="button" className="ip-demo-banner" onClick={() => setSample(false)}>
            <Icon name="eye" size={18} />
            <span>
              {tx('App.3')}{' '}<strong>{tx('App.4')}</strong>
            </span>
            <Icon name="close" size={16} />
          </button>
        )}
        {route === 'club' && signedIn && <ClubScreen clubId={param === 'search' ? undefined : param} initialTab={param === 'search' ? 'search' : undefined} onBack={() => back('family')} />}
        {route === 'club' && !signedIn && <FamilyScreen />}
        {route === 'clubrequests' && (signedIn ? <ClubRequestsScreen onBack={() => back('club')} /> : <FamilyScreen />)}
        {route === 'matches' && (signedIn && param ? <MatchesScreen key={param} teamId={param} matchId={sub} onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'pay' && (signedIn ? <PayScreen onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'costs' && (signedIn && param ? <CostsScreen playerId={param} onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'fund' && (signedIn && param ? <FundScreen teamId={param} onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'ifa' && (signedIn && FEDERATION ? <IfaAdminScreen onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'admin' && (signedIn ? <AdminPanelScreen onBack={() => back('home')} /> : <FamilyScreen />)}
        {route === 'adminparents' && (signedIn ? <AdminGuardiansScreen onBack={() => back('admin')} /> : <FamilyScreen />)}
        {route === 'feedback' && <FeedbackScreen onBack={() => back('family')} />}
        {route === 'me' && <MyDetailsScreen onBack={() => back('family')} />}
        {route === 'adminfeedback' && (signedIn ? <AdminFeedbackScreen onBack={() => back('admin')} /> : <FamilyScreen />)}
        {route === 'adminmetrics' && (signedIn ? <AdminMetricsScreen onBack={() => back('admin')} /> : <FamilyScreen />)}
        {route === 'find' && (signedIn ? <FindScreen onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 't' && (signedIn && param ? <TeamPageScreen teamId={param} onBack={() => back('family')} /> : <FamilyScreen />)}
        {route === 'myteam' && signedIn && param && <MyTeamScreen key={param} teamId={param} tab={sub} onBack={() => go('family')} />}
        {!demoMode && (route === 'home' || route === 'match') && <RealHomeScreen onShowSample={() => setSample(true)} />}
        {!demoMode && (route === 'team' || (route === 'coach' && !coachTeam)) && <RealTeamsScreen onShowSample={() => setSample(true)} />}
        {!demoMode && route === 'calendar' && <RealCalendarScreen onShowSample={() => setSample(true)} />}
        {!demoMode && route === 'career' && <RealCareerScreen playerId={param} onShowSample={() => setSample(true)} />}
        {!demoMode && route === 'family' && <RealFamilyScreen />}
        {route === 'coach' && coachTeam && <TeamCoachScreen key={`${coachTeam.id}/${sub ?? ''}`} teamId={coachTeam.id} sessionId={sub} onBack={() => back('family')} />}
        {demoMode && route === 'home' && <HomeScreen child={child} onNavigate={go} onSwitchChild={openSwitcher} onOpenMatch={() => go('match')} />}
        {demoMode && route === 'team' && <TeamScreen child={child} onOpenMatch={() => go('match')} onOpenCoach={() => go('coach')} />}
        {demoMode && route === 'coach' && !coachTeam && <DemoCoachScreen child={child} onBack={() => back('team')} />}
        {demoMode && route === 'match' && <MatchCenterScreen child={child} onBack={() => (history.length > 1 ? history.back() : go('team'))} />}
        {demoMode && route === 'calendar' && <CalendarScreen child={child} />}
        {demoMode && route === 'career' && <CareerScreen child={child} onSwitchChild={openSwitcher} />}
        {demoMode && route === 'family' && <FamilyScreen />}
        {route === 'myteam' && !signedIn && <FamilyScreen />}
      </main>
      <BottomNav active={route === 'match' ? 'team' : route === 'coach' ? (coachTeam ? 'family' : 'team') : route === 'myteam' || route === 'club' || route === 'clubrequests' || route === 'find' || route === 't' || route === 'matches' || route === 'ifa' || route === 'admin' || route === 'adminparents' || route === 'feedback' || route === 'me' || route === 'adminfeedback' || route === 'adminmetrics' || route === 'fund' || route === 'costs' || route === 'pay' ? 'family' : route} onChange={go} />
      <UserMenuSheet open={menuOpen} onClose={closeMenu} name={parentName} />
      <NotificationsSheet open={bellOpen} onClose={closeBell} demo={demoMode ? child.notifications : undefined} onRead={refreshUnread} />
      <ChildSwitcherSheet open={demoMode && switcherOpen} onClose={closeSwitcher} items={children} selectedId={child.id} onSelect={selectChild} />
    </div>
  );
}
