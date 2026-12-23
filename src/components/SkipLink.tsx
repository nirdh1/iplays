import { focusMain } from '../lib/a11y';
import { tx } from '../i18n';

/**
 * "Skip to content": the first stop for the Tab key, shown only when focused (WCAG 2.4.1).
 * The app routes by #hash, so the link moves focus instead of changing the hash.
 */
export function SkipLink() {
  return (
    <a className="ip-skip" href="#main-content" onClick={(e) => { e.preventDefault(); focusMain(); }}>
      {tx('a11y.skip')}
    </a>
  );
}
