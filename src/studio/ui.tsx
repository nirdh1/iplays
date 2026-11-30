import type { ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';

export type NavItem = { id: string; label: string; icon: IconName };

export function Shell({
  title, subtitle, avatar, onAvatar, nav, active, base, children,
}: {
  title: string; subtitle?: string; avatar: string; onAvatar: () => void;
  nav: NavItem[]; active: string; base: string; children: ReactNode;
}) {
  return (
    <div className="st" dir="rtl">
      <nav className="st-nav" aria-label="ניווט ראשי">
        {nav.map((n) => (
          <a key={n.id} href={`#${base}/${n.id}`} className={n.id === active ? 'on' : ''} aria-current={n.id === active ? 'page' : undefined}>
            <Icon name={n.icon} size={22} />
            <span>{n.label}</span>
          </a>
        ))}
      </nav>
      <div className="st-body">
        <header className="st-top">
          <h1>
            {title}
            {subtitle && <small>{subtitle}</small>}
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

export function Loading() {
  return <div className="st-empty" aria-busy="true">טוען…</div>;
}
export function ErrorLine({ text }: { text: string }) {
  return text ? <p className="st-err" role="alert">{text}</p> : null;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="st-empty">{children}</div>;
}
/** A module that is planned but not built: says so, shows no numbers. */
export function Soon({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="st-card">
      <h2>
        {title} <span className="st-tag amber">בקרוב</span>
      </h2>
      <p className="st-mut" style={{ margin: 0 }}>{children}</p>
    </section>
  );
}
export function Fill({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="st-bar" role="img" aria-label={`${value} מתוך ${max}`}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}
