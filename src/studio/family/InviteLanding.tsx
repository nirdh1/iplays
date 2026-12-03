import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { clearPendingCoachInvite } from '../../lib/coachInvite';
import { invitePreview, inviteSportLabel, type InvitePreview } from '../invite';
import '../studio.css';

/**
 * A coach's invite link opened without an account: the invite itself, at once.
 * Who the coach is, the kind of training and what the family gets. Sign-in is asked
 * only when the parent presses "continue", and the app comes back here after it.
 * Nothing about a child is shown on this screen (that needs a signed-in parent).
 */
export function InviteLanding({ token, onContinue }: { token: string; onContinue: (coach: string) => void }) {
  const [inv, setInv] = useState<InvitePreview | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    invitePreview(token)
      .then((v) => {
        if (!live) return;
        setInv(v);
        if (!v || v.state !== 'ok') clearPendingCoachInvite();
      })
      .catch(() => live && setInv(null));
    return () => {
      live = false;
    };
  }, [token]);

  if (inv === undefined)
    return (
      <div className="st" dir="rtl">
        <div className="st-flow st-invite" aria-busy="true"><Brand /></div>
      </div>
    );

  if (!inv || inv.state !== 'ok') {
    const why = !inv ? 'הקישור לא תקין. ודאו שהעתקתם אותו במלואו, או בקשו מהמאמן קישור חדש.'
      : inv.state === 'expired' ? 'פג התוקף של הקישור. בקשו מהמאמן קישור חדש.'
      : inv.state === 'used' ? 'הקישור כבר נוצל. אם כבר הצטרפתם, היכנסו לאפליקציה. אחרת בקשו מהמאמן קישור חדש.'
      : 'המאמן ביטל את הקישור. בקשו ממנו קישור חדש.';
    return (
      <div className="st" dir="rtl">
        <main className="st-flow st-invite">
          <Brand />
          <section className="st-card st-invite-card" aria-label="ההזמנה">
            <span className="st-tag red">ההזמנה לא בתוקף</span>
            <h1>{inv ? `ההזמנה של ${inv.coach} כבר לא פעילה` : 'לא מצאנו את ההזמנה'}</h1>
            <p className="st-mut">{why}</p>
            <a className="st-btn big line" href="#" onClick={(e) => { e.preventDefault(); window.location.replace('#'); }}>לכניסה לאפליקציה</a>
          </section>
        </main>
      </div>
    );
  }

  const sport = inviteSportLabel(inv.sport);
  const personal = inv.personal;
  const self = inv.relation === 'self';
  return (
    <div className="st" dir="rtl">
      <main className="st-flow st-invite">
        <Brand />
        <div className="st-invite-grid">
          <section className="st-hero vio st-invite-card" aria-labelledby="inv-title">
            <div className="who">
              <span className="st-av lg" aria-hidden="true">{initialsOf(inv.coach)}</span>
              <div>
                <small>{self ? 'הוזמנת להתאמן אצל' : 'הוזמנתם להתאמן אצל'}</small>
                <h1 id="inv-title">{inv.coach}</h1>
              </div>
            </div>
            <div className="tags">
              <span className="st-tag"><Icon name="whistle" size={14} /> אימון אישי</span>
              {sport && <span className="st-tag sky"><Icon name="sports" size={14} /> {sport}</span>}
              {personal && <span className="st-tag gold">קישור אישי</span>}
            </div>
            <p className="lead">
              {personal
                ? self
                  ? 'המאמן כבר פתח לך כרטיס שחקן. אחרי הכניסה תראה את השם שלך ותאשר שזה אתה.'
                  : 'המאמן כבר פתח כרטיס לילד שלכם. אחרי הכניסה תראו את השם ותאשרו שאתם ההורים.'
                : 'אחרי הכניסה תבחרו מי מתאמן, ותוכלו להירשם לאימון הראשון.'}
            </p>
            <div className="cta">
              <button type="button" className="st-btn big" onClick={() => onContinue(inv.coach)}>המשך לאישור ההזמנה</button>
              <small className="st-mut">נבקש כניסה עם המייל (לינק או קוד). אחרי הכניסה תחזרו לכאן לאישור.</small>
            </div>
          </section>
          <section className="st-card st-invite-gets" aria-labelledby="inv-gets">
            <h2 id="inv-gets">מה תקבלו אחרי ההצטרפות</h2>
            <ul>
              <li><Icon name="calendar" size={18} /><span>הרשמה לאימונים אצל {inv.coach}, ותזכורת לפני כל אימון</span></li>
              <li><Icon name="clock" size={18} /><span>לוח אימונים אחד: אימוני הקבוצה והאימונים האישיים, כל אחד בצבע שלו</span></li>
              <li><Icon name="star" size={18} /><span>כרטיס שחקן עם מדדים, שיאים והתקדמות</span></li>
              <li><Icon name="lock" size={18} /><span>המאמן רואה רק את השם, ההרשמות והנוכחות אצלו</span></li>
              <li><Icon name="check" size={18} /><span>חינם להורים ולשחקנים</span></li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}

function initialsOf(name: string) {
  const p = name.replace(/[·|,-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  return (p[0]?.[0] ?? '') + (p[1]?.[0] ?? '') || '·';
}

function Brand() {
  return (
    <div className="st-invite-brand">
      <span aria-hidden="true">i</span>
      <b>iPlays</b>
    </div>
  );
}
