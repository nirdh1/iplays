/**
 * Accessibility helpers that work across every screen (IS 5568 / WCAG 2.2 AA):
 * - Tabs: the app's tab rows (role="tablist") answer the arrow keys, Home and End, as screen
 *   reader users expect. Tab still reaches every tab, so nothing else changes.
 * - Page title: the browser tab and the screen reader say which screen is open ("<screen> · iPlays"),
 *   from the screen's main heading (WCAG 2.4.2).
 * - Skip link target: focusMain() moves the keyboard to the screen's content (WCAG 2.4.1).
 */
const APP = 'iPlays';

function onTabKeys(e: KeyboardEvent) {
  const tab = (e.target as HTMLElement | null)?.closest?.('[role="tab"]') as HTMLElement | null;
  if (!tab || e.altKey || e.ctrlKey || e.metaKey) return;
  const list = tab.closest('[role="tablist"]');
  if (!list) return;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')].filter((t) => !t.hasAttribute('disabled') && t.offsetParent !== null && t.closest('[role="tablist"]') === list);
  const i = tabs.indexOf(tab);
  if (i < 0) return;
  // in a right-to-left row the "next" tab is on the left
  const rtl = getComputedStyle(list).direction === 'rtl';
  const vertical = list.getAttribute('aria-orientation') === 'vertical';
  let next = -1;
  if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = tabs.length - 1;
  else if (vertical ? e.key === 'ArrowDown' : e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (i + 1) % tabs.length;
  else if (vertical ? e.key === 'ArrowUp' : e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (i - 1 + tabs.length) % tabs.length;
  if (next < 0) return;
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click(); // tabs here switch on selection, like a click
}

let titleTimer = 0;
function syncTitle() {
  window.clearTimeout(titleTimer);
  titleTimer = window.setTimeout(() => {
    const open = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]:not([inert]) h2, [role="dialog"][aria-modal="true"]:not([inert]) h1');
    const h = document.querySelector<HTMLElement>('main h1, h1') ?? open;
    const text = (h?.innerText || '').replace(/\s+/g, ' ').trim();
    const title = text && text !== APP ? `${text} · ${APP}` : APP;
    if (document.title !== title) document.title = title;
  }, 150);
}

/** Moves keyboard focus to the screen's main content (the skip link's target). */
export function focusMain(scroll = true) {
  const main = document.querySelector<HTMLElement>('#main-content, main, [role="main"]');
  if (!main) return;
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus({ preventScroll: true });
  if (scroll) main.scrollIntoView({ block: 'start' });
}

let started = false;
export function startA11y() {
  if (started || typeof document === 'undefined') return;
  started = true;
  document.addEventListener('keydown', onTabKeys);
  window.addEventListener('hashchange', syncTitle);
  new MutationObserver(syncTitle).observe(document.body, { childList: true, subtree: true, characterData: true });
  syncTitle();
}
