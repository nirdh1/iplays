import { Icon } from '../components/Icon';
import { cleanLink, navHref } from '../lib/venueLink';
import { tx } from '../i18n';

export { cleanLink, isNavLink, joinVenue, linkError, navHref, splitVenue, venueText } from '../lib/venueLink';

/** "Waze" button next to a place. Renders nothing when there is no place. */
export function WazeButton({ venue, compact }: { venue: string | null | undefined; compact?: boolean }) {
  const href = navHref(venue);
  if (!href) return null;
  return compact ? (
    <a className="st-btn line" style={{ minHeight: 44, width: 44, padding: 0, flex: 'none' }} aria-label={tx('studio.venue.0')}
      href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><Icon name="navigate" size={20} /></a>
  ) : (
    <a className="st-btn line" style={{ justifySelf: 'start', minHeight: 40 }} href={href} target="_blank" rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}><Icon name="navigate" size={18} />{' '}{tx('studio.venue.0')}</a>
  );
}

/** Place + optional Waze link, for the coach's training forms. */
export function VenueFields({ text, link, onText, onLink, placeholder, row }: {
  text: string; link: string; onText: (v: string) => void; onLink: (v: string) => void; placeholder?: string; row?: boolean;
}) {
  const linkInput = (
    <input type="url" inputMode="url" dir="ltr" maxLength={240} placeholder="https://waze.com/ul/…" value={link}
      onChange={(e) => onLink(cleanLink(e.target.value))} />
  );
  const textInput = <input maxLength={200} placeholder={placeholder} value={text} onChange={(e) => onText(e.target.value)} />;
  return row ? (
    <>
      <label className="r"><span>{tx('studio.venue.1')}</span>{textInput}</label>
      <label className="r"><span>{tx('studio.venue.2')}</span>{linkInput}</label>
    </>
  ) : (
    <>
      <label>{tx('studio.venue.1')}{textInput}</label>
      <label>{tx('studio.venue.3')}
        {linkInput}
        <small className="st-mut">{tx('studio.venue.4')}</small>
      </label>
    </>
  );
}
