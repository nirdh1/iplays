import { Icon } from '../components/Icon';
import { cleanLink, navHref } from '../lib/venueLink';

export { cleanLink, isNavLink, joinVenue, linkError, navHref, splitVenue, venueText } from '../lib/venueLink';

/** "Waze" button next to a place. Renders nothing when there is no place. */
export function WazeButton({ venue, compact }: { venue: string | null | undefined; compact?: boolean }) {
  const href = navHref(venue);
  if (!href) return null;
  return compact ? (
    <a className="st-btn line" style={{ minHeight: 44, width: 44, padding: 0, flex: 'none' }} aria-label="ניווט ב-Waze"
      href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><Icon name="navigate" size={20} /></a>
  ) : (
    <a className="st-btn line" style={{ justifySelf: 'start', minHeight: 40 }} href={href} target="_blank" rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}><Icon name="navigate" size={18} /> ניווט ב-Waze</a>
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
      <label className="r"><span>מקום</span>{textInput}</label>
      <label className="r"><span>קישור Waze</span>{linkInput}</label>
    </>
  ) : (
    <>
      <label>מקום{textInput}</label>
      <label>קישור Waze (לא חובה)
        {linkInput}
        <small className="st-mut">ב-Waze: מחפשים את המקום, לוחצים "שיתוף" ומעתיקים את הקישור. בלי קישור, הכפתור יחפש את שם המקום.</small>
      </label>
    </>
  );
}
