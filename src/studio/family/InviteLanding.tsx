import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Logo } from '../../components/Logo';
import { clearPendingCoachInvite } from '../../lib/coachInvite';
import { tx } from '../../i18n';
import { textDir } from '../../i18n/format';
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
      <div className="st" dir={textDir()}>
        <div className="st-flow st-invite" aria-busy="true">
          <Logo height={34} tone="white" />
        </div>
      </div>
    );

  if (!inv || inv.state !== 'ok') {
    const why = !inv ? tx('invite.whyMissing')
      : inv.state === 'expired' ? tx('invite.whyExpired')
      : inv.state === 'used' ? tx('invite.whyUsed')
      : tx('invite.whyRevoked');
    return (
      <div className="st" dir={textDir()}>
        <main className="st-flow st-invite">
          <Logo height={34} tone="white" />
          <section className="st-card st-invite-card" aria-labelledby="inv-title">
            <span className="st-tag red">{tx('invite.notValid')}</span>
            <h1 id="inv-title">{inv ? tx('invite.inactiveTitle', { coach: inv.coach }) : tx('invite.notFoundTitle')}</h1>
            <p className="st-mut">{why}</p>
            <a className="st-btn big line" href="#login">{tx('invite.toApp')}</a>
          </section>
        </main>
      </div>
    );
  }

  const sport = inviteSportLabel(inv.sport);
  const self = inv.relation === 'self';
  return (
    <div className="st" dir={textDir()}>
      <main className="st-flow st-invite">
        <Logo height={34} tone="white" />
        <div className="st-invite-grid">
          <section className="st-hero vio st-invite-card" aria-labelledby="inv-title">
            <div className="who">
              <span className="st-av lg" aria-hidden="true">{initialsOf(inv.coach)}</span>
              <div>
                <small>{self ? tx('invite.invitedSelf') : tx('invite.invitedFamily')}</small>
                <h1 id="inv-title">{inv.coach}</h1>
              </div>
            </div>
            <div className="tags">
              <span className="st-tag"><Icon name="whistle" size={14} /> {tx('invite.personalTraining')}</span>
              {sport && <span className="st-tag sky"><Icon name="sports" size={14} /> {sport}</span>}
              {inv.personal && <span className="st-tag gold">{tx('invite.personalLink')}</span>}
            </div>
            <p className="lead">
              {inv.personal ? (self ? tx('invite.leadPersonalSelf') : tx('invite.leadPersonalFamily')) : tx('invite.leadGeneral')}
            </p>
            <div className="cta">
              <button type="button" className="st-btn big" onClick={() => onContinue(inv.coach)}>{tx('invite.continue')}</button>
              <small className="st-mut">{tx('invite.continueHint')}</small>
            </div>
          </section>
          <section className="st-card st-invite-gets" aria-labelledby="inv-gets">
            <h2 id="inv-gets">{tx('invite.getsTitle')}</h2>
            <ul>
              <li><Icon name="calendar" size={18} /><span>{tx('invite.gets1', { coach: inv.coach })}</span></li>
              <li><Icon name="clock" size={18} /><span>{tx('invite.gets2')}</span></li>
              <li><Icon name="star" size={18} /><span>{tx('invite.gets3')}</span></li>
              <li><Icon name="lock" size={18} /><span>{tx('invite.gets4')}</span></li>
              <li><Icon name="check" size={18} /><span>{tx('invite.gets5')}</span></li>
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
