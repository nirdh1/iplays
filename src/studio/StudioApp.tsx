import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { lastWorkspace, readStudioHash, rememberWorkspace, type Workspace } from './access';
import { CoachShell } from './coach/CoachShell';
import { FamilyShell } from './family/FamilyShell';
import './studio.css';

/**
 * iPlays Studio: one app, a workspace per role. #studio opens the last
 * workspace (or asks), #studio/coach/... and #studio/family/... open one.
 */
export function StudioApp() {
  const [route, setRoute] = useState(readStudioHash());
  useEffect(() => {
    const on = () => setRoute(readStudioHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    if (route.ws) rememberWorkspace(route.ws);
    else {
      const last = lastWorkspace();
      if (last === 'coach' || last === 'family') window.location.replace(`#studio/${last}`);
    }
  }, [route.ws]);

  if (route.ws === 'coach') return <CoachShell tab={route.tab} param={route.param} />;
  if (route.ws === 'family') return <FamilyShell tab={route.tab} param={route.param} />;
  return <ChooseWorkspace />;
}

function ChooseWorkspace() {
  const { profile } = useAuth();
  const pick = (w: Workspace) => {
    rememberWorkspace(w);
    window.location.hash = w === 'team' ? 'home' : `studio/${w}`;
  };
  const first = profile?.full_name?.split(' ')[0];
  return (
    <div className="st" dir="rtl">
      <div className="st-choose">
        <div className="box">
          <h1>{first ? `שלום ${first},` : 'שלום,'} איך נמשיך?</h1>
          <p style={{ margin: 0, color: '#b8bee3' }}>אפשר לעבור בין הסביבות בכל רגע מתפריט האווטאר.</p>
          <button type="button" className="opt" onClick={() => pick('coach')}>
            <b>אני מאמן</b>
            <span>אימונים, מתאמנים, נוכחות והתקדמות</span>
          </button>
          <button type="button" className="opt" onClick={() => pick('family')}>
            <b>אני הורה או מתאמן</b>
            <span>הרשמה לאימונים, תרגול בבית וההתקדמות של הילד</span>
          </button>
          <button type="button" className="opt" onClick={() => pick('team')}>
            <b>הקבוצה שלי (האפליקציה הקיימת)</b>
            <span>משחקי ליגה, הסעות וקבוצת הכדורגל</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Avatar menu shared by both shells: switch workspace, back to the team app, sign out. */
export function WorkspaceMenu({ current, onClose }: { current: 'coach' | 'family'; onClose: () => void }) {
  const { signOut } = useAuth();
  const go = (hash: string, w?: Workspace) => {
    if (w) rememberWorkspace(w);
    onClose();
    window.location.hash = hash;
  };
  return (
    <div className="st-menu" role="dialog" aria-modal="true" aria-label="תפריט" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {current !== 'coach' && <button type="button" onClick={() => go('studio/coach', 'coach')}>מעבר לסביבת המאמן</button>}
        {current !== 'family' && <button type="button" onClick={() => go('studio/family', 'family')}>מעבר לסביבת ההורה</button>}
        <button type="button" onClick={() => go('home', 'team')}>הקבוצה שלי (האפליקציה הקיימת)</button>
        <button type="button" onClick={() => go('me')}>הפרטים שלי</button>
        <button type="button" onClick={() => go('feedback')}>צור קשר · דיווח על תקלה</button>
        <button type="button" onClick={() => void signOut()}>יציאה</button>
        <button type="button" onClick={onClose} style={{ color: 'var(--st-mut)' }}>סגירה</button>
      </div>
    </div>
  );
}

export function initials(name: string | undefined | null) {
  const p = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return (p[0]?.[0] ?? '') + (p[1]?.[0] ?? '') || '·';
}
