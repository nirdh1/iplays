import { useState } from 'react';
import { createPortal } from 'react-dom';
import { tx } from '../i18n';
import { A11Y_SIZES, DEFAULT_PREFS, applyPrefs, readPrefs, type A11yPrefs } from '../lib/a11y';
import { ModalFrame } from './ModalFrame';

/** Where the published accessibility statement lives. Empty until it is published (after the manual check). */
export const ACCESSIBILITY_STATEMENT_URL = '';

/**
 * The accessibility button: fixed in the bottom corner of every screen, opens a menu with text
 * size (up to 150%), high contrast, stop motion, underlined links and reset. The choices are
 * saved on this device (src/lib/a11y.ts). It is our own code, on top of the accessible code itself,
 * not an overlay plugin.
 */
export function A11yMenu() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<A11yPrefs>(readPrefs);
  const set = (p: A11yPrefs) => { setPrefs(p); applyPrefs(p); };
  const toggle = (k: 'contrast' | 'still' | 'links') => set({ ...prefs, [k]: !prefs[k] });
  const changed = prefs.size !== 100 || prefs.contrast || prefs.still || prefs.links;

  return createPortal(
    <>
      <button type="button" className={changed ? 'a11y-fab on' : 'a11y-fab'} aria-haspopup="dialog" aria-expanded={open}
        aria-label={tx('a11yMenu.open')} onClick={() => setOpen(true)}>
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="4.2" r="2.1" fill="currentColor" />
          <path d="M4.5 8.2c2.4.7 4.9 1 7.5 1s5.1-.3 7.5-1M12 9.2v4.6m0 0-3 6.4m3-6.4 3 6.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ModalFrame className="a11y-menu-back" label={tx('a11yMenu.title')} onClose={() => setOpen(false)}>
          <div className="a11y-menu" onClick={(e) => e.stopPropagation()}>
            <div className="a11y-menu-head">
              <h2>{tx('a11yMenu.title')}</h2>
              <button type="button" className="a11y-x" aria-label={tx('a11yMenu.close')} onClick={() => setOpen(false)}>×</button>
            </div>
            <div role="group" aria-labelledby="a11y-size-label">
              <p id="a11y-size-label" className="a11y-label">{tx('a11yMenu.size')}</p>
              <div className="a11y-sizes">
                {A11Y_SIZES.map((n) => (
                  <button key={n} type="button" aria-pressed={prefs.size === n} className={prefs.size === n ? 'on' : ''} onClick={() => set({ ...prefs, size: n })}>
                    <span dir="ltr">{n}%</span>
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="a11y-row" aria-pressed={prefs.contrast} onClick={() => toggle('contrast')}>
              <span>{tx('a11yMenu.contrast')}</span><i aria-hidden="true">{prefs.contrast ? tx('a11yMenu.on') : tx('a11yMenu.off')}</i>
            </button>
            <button type="button" className="a11y-row" aria-pressed={prefs.still} onClick={() => toggle('still')}>
              <span>{tx('a11yMenu.still')}</span><i aria-hidden="true">{prefs.still ? tx('a11yMenu.on') : tx('a11yMenu.off')}</i>
            </button>
            <button type="button" className="a11y-row" aria-pressed={prefs.links} onClick={() => toggle('links')}>
              <span>{tx('a11yMenu.links')}</span><i aria-hidden="true">{prefs.links ? tx('a11yMenu.on') : tx('a11yMenu.off')}</i>
            </button>
            <button type="button" className="a11y-reset" disabled={!changed} onClick={() => set({ ...DEFAULT_PREFS })}>{tx('a11yMenu.reset')}</button>
            <p className="a11y-note">{tx('a11yMenu.saved')}</p>
            {ACCESSIBILITY_STATEMENT_URL && <a className="a11y-statement" href={ACCESSIBILITY_STATEMENT_URL}>{tx('a11yMenu.statement')}</a>}
          </div>
        </ModalFrame>
      )}
    </>,
    document.body,
  );
}
