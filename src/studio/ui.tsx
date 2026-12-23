import { Logo } from '../components/Logo';
import type { ReactNode } from 'react';

/** In-app page changes since the app opened: the back arrow steps back through them, else goes home. */
let steps = 0;
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { steps += 1; });
function goBack(home: string) {
  if (steps > 0 && window.history.length > 1) {
    steps -= 2; // the back step itself fires one more hashchange
    if (steps < 0) steps = 0;
    window.history.back();
  } else window.location.hash = home;
}
import { Icon, type IconName } from '../components/Icon';
import { Bell } from './Bell';
import { AdminPendingBanner } from '../components/AdminPendingBanner';
import { InboxToast } from '../components/InboxToast';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';
import { SkipLink } from '../components/SkipLink';

export type NavItem = { id: string; label: string; icon: IconName; /** shorter label for the phone's bottom bar */ short?: string };

export function Shell({
  title, subtitle, avatar, onAvatar, nav, active, base, dark, footer, children,
}: {
  title: string; subtitle?: string; avatar: string; onAvatar: () => void;
  nav: NavItem[]; active: string; base: string; dark?: boolean;
  /** settings / sign-out, kept apart at the bottom of the side menu (desktop; on the phone they are in the avatar menu) */
  footer?: { settings?: string; onSignOut?: () => void };
  children: ReactNode;
}) {
  return (
    <div className={dark ? 'st dark' : 'st'} dir={textDir()}>
      <SkipLink />
      <nav className="st-nav" aria-label={tx('studio.ui.0')}>
        <a className="brand" href={`#${base}`} aria-label={tx('studio.ui.1')}><Logo height={34} tone="white" /></a>
        {nav.map((n) => (
          <a key={n.id} href={`#${base}/${n.id}`} className={n.id === active ? 'on' : ''} aria-current={n.id === active ? 'page' : undefined}>
            <Icon name={n.icon} size={24} />
            {n.short ? <><span className="lg">{n.label}</span><span className="sm">{n.short}</span></> : <span>{n.label}</span>}
          </a>
        ))}
        {footer && (
          <div className="st-nav-foot">
            {footer.settings && (
              <a href={`#${base}/${footer.settings}`} className={active === footer.settings ? 'on' : ''} aria-current={active === footer.settings ? 'page' : undefined}>
                <Icon name="settings" size={22} /><span>{tx('studio.ui.2')}</span>
              </a>
            )}
            {footer.onSignOut && (
              <button type="button" onClick={footer.onSignOut}><Icon name="logout" size={22} /><span>{tx('studio.ui.3')}</span></button>
            )}
          </div>
        )}
      </nav>
      <div className="st-body">
        <header className="st-top">
          {(steps > 0 || active !== nav[0]?.id) && (
            <button type="button" className="st-bell st-back" onClick={() => goBack(`#${base}`)} aria-label={tx('studio.ui.4')}>
              <Icon name="back" size={22} />
            </button>
          )}
          <h1>
            {subtitle && <small>{subtitle}</small>}
            {title}
          </h1>
          <Bell />
          <button type="button" className="st-av" onClick={onAvatar} aria-label={tx('studio.ui.5')}>
            <span aria-hidden="true" className="st-av-txt" data-t={avatar} />
          </button>
        </header>
        <main className="st-main" id="main-content">
          <AdminPendingBanner dark />
          <InboxToast />
          {children}
        </main>
      </div>
    </div>
  );
}

/** Full-screen step (setup, live check-in, report): no navigation, one job. */
export function Flow({ back, label, right, dark, wide, heading, children }: { back?: string; label?: string; right?: ReactNode; dark?: boolean; wide?: boolean;
  /** the screen's name for screen readers, when the screen shows no heading of its own */ heading?: string; children: ReactNode }) {
  return (
    <div className={dark ? 'st dark st-live' : 'st'} dir={textDir()}>
      <div className={wide ? 'st-flow wide' : 'st-flow'} role="main" id="main-content">
        <div className="bar">
          {back ? (
            <a className="back" href={back} aria-label={tx('studio.ui.4')}><Icon name="back" size={22} /></a>
          ) : <span style={{ width: 44 }} />}
          {label && <span className="st-mut">{label}</span>}
          {right ?? <span style={{ width: 44 }} />}
        </div>
        {heading && <h1 className="st-sr">{heading}</h1>}
        {children}
      </div>
    </div>
  );
}

export function Loading() {
  return <div className="st-empty" aria-busy="true">{tx('studio.ui.6')}</div>;
}
export function ErrorLine({ text }: { text: string }) {
  return text ? <p className="st-err" role="alert">{text}</p> : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="st-empty">{children}</div>;
}
export function Fill({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="st-bar" role="img" aria-label={tx('studio.ui.7', { v0: value, v1: max })}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/** A shirt number, or initials when the player has none. */
export function Jersey({ number, name, lg }: { number: number | null | undefined; name: string; lg?: boolean }) {
  const label = number != null ? String(number) : initialsOf(name);
  return (
    <span className={lg ? 'st-jersey lg' : 'st-jersey'} aria-hidden="true">
      {label}
    </span>
  );
}

/** A to-do row with an icon tile. */
export function Todo({ icon, tone, title, sub, href, action }: {
  icon: IconName; tone?: 'gold' | 'red' | 'sky'; title: ReactNode; sub?: ReactNode; href?: string; action?: ReactNode;
}) {
  const inner = (
    <>
      <span className={tone ? `ic ${tone}` : 'ic'}><Icon name={icon} size={22} /></span>
      <span className="grow"><b>{title}</b>{sub && <span className="sub">{sub}</span>}</span>
      {action ?? (href && <Icon name="chevron" size={18} />)}
    </>
  );
  return href ? <a className="st-todo" href={href}>{inner}</a> : <div className="st-todo">{inner}</div>;
}

export function initialsOf(name: string | undefined | null) {
  const p = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return (p[0]?.[0] ?? '') + (p[1]?.[0] ?? '') || '·';
}

/** A glowing progress ring with content in the middle (countdowns, completion). */
export function Ring({ value, size = 92, stroke = 7, color = 'var(--st-vio)', children }: {
  value: number; size?: number; stroke?: number; color?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="st-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      </svg>
      <div className="in">{children}</div>
    </div>
  );
}
