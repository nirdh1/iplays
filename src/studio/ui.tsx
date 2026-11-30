import type { ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';

export type NavItem = { id: string; label: string; icon: IconName };

export function Shell({
  title, subtitle, avatar, onAvatar, nav, active, base, dark, children,
}: {
  title: string; subtitle?: string; avatar: string; onAvatar: () => void;
  nav: NavItem[]; active: string; base: string; dark?: boolean; children: ReactNode;
}) {
  return (
    <div className={dark ? 'st dark' : 'st'} dir="rtl">
      <nav className="st-nav" aria-label="ניווט ראשי">
        {nav.map((n) => (
          <a key={n.id} href={`#${base}/${n.id}`} className={n.id === active ? 'on' : ''} aria-current={n.id === active ? 'page' : undefined}>
            <Icon name={n.icon} size={24} />
            <span>{n.label}</span>
          </a>
        ))}
      </nav>
      <div className="st-body">
        <header className="st-top">
          <h1>
            {subtitle && <small>{subtitle}</small>}
            {title}
          </h1>
          <button type="button" className="st-av" onClick={onAvatar} aria-label="תפריט">
            {avatar}
          </button>
        </header>
        <main className="st-main">{children}</main>
      </div>
    </div>
  );
}

/** Full-screen step (setup, live check-in, report): no navigation, one job. */
export function Flow({ back, label, right, dark, children }: { back?: string; label?: string; right?: ReactNode; dark?: boolean; children: ReactNode }) {
  return (
    <div className={dark ? 'st dark st-live' : 'st'} dir="rtl">
      <div className="st-flow">
        <div className="bar">
          {back ? (
            <a className="back" href={back} aria-label="חזרה"><Icon name="back" size={22} /></a>
          ) : <span style={{ width: 44 }} />}
          {label && <span className="st-mut">{label}</span>}
          {right ?? <span style={{ width: 44 }} />}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Loading() {
  return <div className="st-empty" aria-busy="true">טוען…</div>;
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
    <div className="st-bar" role="img" aria-label={`${value} מתוך ${max}`}>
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
