/**
 * Share links that carry no child data:
 * - TeamLinkShare: the team's page (#t/<id>). Opens the team card and roster names
 *   (as the open search shows them); joining needs staff/parent approval.
 * - AppLinkShare: the app itself, no team and no child.
 * Any member can share them.
 */
import { Icon } from '../components/Icon';
import { Button } from '../components/ui';
import { teamLink } from '../lib/joinApi';
import { tx } from '../i18n';

export function appLink() {
  return `${window.location.origin}${window.location.pathname}`;
}

function ShareButtons({ link, text, label }: { link: string; text: string; label: string }) {
  return (
    <>
      <input className="ip-input ip-invite-link" dir="ltr" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={label} />
      <div className="ip-btn-row">
        <a className="ip-btn ip-btn--lime ip-btn--md" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          <Icon name="chat" size={20} />
          <span>{tx('screens.TeamLinkShare.0')}</span>
        </a>
        {typeof navigator !== 'undefined' && !!navigator.share && (
          <Button variant="ghost" onClick={() => void navigator.share({ title: 'iPlays', text }).catch(() => undefined)}>
            {tx('screens.TeamLinkShare.1')}
          </Button>
        )}
      </div>
    </>
  );
}

export function TeamLinkShare({ teamId, teamName }: { teamId: string; teamName: string }) {
  const link = teamLink(teamId);
  const text = tx('screens.TeamLinkShare.2', { v0: teamName, v1: link });
  return (
    <div className="ip-invite">
      <p className="ip-muted">
        {tx('screens.TeamLinkShare.3')}
      </p>
      <ShareButtons link={link} text={text} label={tx('screens.TeamLinkShare.4')} />
    </div>
  );
}

export function AppLinkShare() {
  const link = appLink();
  const text = tx('screens.TeamLinkShare.5', { v0: link });
  return (
    <div className="ip-invite">
      <p className="ip-muted">
        {tx('screens.TeamLinkShare.6')}
      </p>
      <ShareButtons link={link} text={text} label={tx('screens.TeamLinkShare.7')} />
    </div>
  );
}
