import { tx } from '../i18n';
/*
 * A place is stored as one text column. A coach (or parent) can add a Waze / Google Maps link to it:
 * it stays in the same text, after the place name ("מגרש הדר יוסף https://waze.com/ul/..."), so no
 * database change is needed. Screens show the name without the link, and the navigate button opens
 * the link. Without a link, the button searches Waze for the place name.
 */

export const urlRe = /https?:\/\/\S+/i;

/** Only navigation links: Waze or Google Maps. Anything else is not turned into a button. */
export function isNavLink(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (h === 'waze.com' || h.endsWith('.waze.com')) return true;
    if (h === 'maps.app.goo.gl') return true;
    if (h === 'goo.gl' && u.pathname.startsWith('/maps')) return true;
    if (h === 'maps.google.com') return true;
    if ((h === 'google.com' || h === 'www.google.com' || h === 'google.co.il' || h === 'www.google.co.il') && u.pathname.startsWith('/maps')) return true;
    return false;
  } catch {
    return false;
  }
}

/** Splits a stored venue into the place name and its navigation link (if any). */
export function splitVenue(venue: string | null | undefined): { text: string; link: string } {
  const v = (venue ?? '').trim();
  const m = v.match(urlRe);
  if (!m || !isNavLink(m[0])) return { text: v, link: '' };
  const text = (v.slice(0, m.index) + ' ' + v.slice((m.index ?? 0) + m[0].length)).replace(/\s+/g, ' ').replace(/[\s·,-]+$/, '').trim();
  return { text, link: m[0] };
}

/** Joins a place name and a link back into one stored value. */
export const joinVenue = (text: string, link: string) => [text.trim(), link.trim()].filter(Boolean).join(' ');

/** The place as people read it: the name, without the link. */
export function venueText(venue: string | null | undefined): string {
  const { text, link } = splitVenue(venue);
  return text || (link ? tx('lib.venueLink.0') : '');
}

/** Where the navigate button goes: the coach's own link, else a Waze search for the place. */
export function navHref(venue: string | null | undefined): string {
  const { text, link } = splitVenue(venue);
  if (link) return link;
  return text ? `https://waze.com/ul?q=${encodeURIComponent(text)}&navigate=yes` : '';
}

/** Pulls a link out of whatever the coach pasted (Waze "share" text includes words around it). */
export function cleanLink(pasted: string): string {
  const m = pasted.match(urlRe);
  return m ? m[0] : pasted.trim();
}

/** Checks a pasted link; returns an error line or ''. */
export function linkError(link: string, text: string): string {
  if (!link.trim()) return '';
  if (!isNavLink(link)) return tx('lib.venueLink.1');
  if (joinVenue(text, link).length > 250) return tx('lib.venueLink.2');
  return '';
}

