/**
 * Marketing home page: what a signed-out visitor sees at the bare address (iplays.io).
 *
 * - Three demos that need no sign-up (coach, parent, player). They run on invented data served
 *   from memory (src/studio/demo/backend.ts) against a host that does not exist, so nothing is
 *   read from or written to the real database.
 * - "כניסה" and "הרשמה" open the existing sign-in screen (#login, #signup).
 * - Deep links, invites and returning users skip this page (see SignedOutEntry in App.tsx).
 *
 * Product rules this page keeps: use is free for everyone and no price is shown; no link to any
 * football association; football and basketball get the full features, other sports the shared
 * core. All visible text is in COPY, so it can be translated in one place.
 */
import { useEffect } from 'react';
import { Logo } from '../components/Logo';
import { Icon } from '../components/Icon';
import { startStudioDemo } from '../lib/supabase';
import type { DemoMode } from '../studio/demo/backend';
import '../theme/landing.css';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';

type IconName = Parameters<typeof Icon>[0]['name'];

const COPY = {
  skip: tx('screens.LandingPage.0'),
  nav: { login: tx('screens.LandingPage.1'), signup: tx('screens.LandingPage.2') },
  hero: {
    kicker: tx('screens.LandingPage.3'),
    title: tx('screens.LandingPage.4'),
    lead: tx('screens.LandingPage.5'),
    tryDemo: tx('screens.LandingPage.6'),
    signup: tx('screens.LandingPage.7'),
    note: tx('screens.LandingPage.8'),
    sports: tx('screens.LandingPage.9'),
  },
  demos: {
    title: tx('screens.LandingPage.10'),
    lead: tx('screens.LandingPage.11'),
    open: tx('screens.LandingPage.12'),
    cards: [
      { mode: 'coach', icon: 'whistle', title: tx('screens.LandingPage.13'), text: tx('screens.LandingPage.14'), img: 'coach' },
      { mode: 'parent', icon: 'family', title: tx('screens.LandingPage.15'), text: tx('screens.LandingPage.16'), img: 'parent' },
      { mode: 'player', icon: 'star', title: tx('screens.LandingPage.17'), text: tx('screens.LandingPage.18'), img: 'player' },
    ] as { mode: DemoMode; icon: IconName; title: string; text: string; img: string }[],
  },
  coach: {
    title: tx('screens.LandingPage.19'),
    items: [
      { icon: 'calendar', title: tx('screens.LandingPage.20'), text: tx('screens.LandingPage.21') },
      { icon: 'check', title: tx('screens.LandingPage.22'), text: tx('screens.LandingPage.23') },
      { icon: 'wallet', title: tx('screens.LandingPage.24'), text: tx('screens.LandingPage.25') },
      { icon: 'message', title: tx('screens.LandingPage.26'), text: tx('screens.LandingPage.27') },
      { icon: 'clipboard', title: tx('screens.LandingPage.28'), text: tx('screens.LandingPage.29') },
      { icon: 'external', title: tx('screens.LandingPage.30'), text: tx('screens.LandingPage.31') },
    ] as { icon: IconName; title: string; text: string }[],
  },
  parent: {
    title: tx('screens.LandingPage.32'),
    items: [
      { icon: 'team', title: tx('screens.LandingPage.33'), text: tx('screens.LandingPage.34') },
      { icon: 'calendar', title: tx('screens.LandingPage.35'), text: tx('screens.LandingPage.36') },
      { icon: 'car', title: tx('screens.LandingPage.37'), text: tx('screens.LandingPage.38') },
      { icon: 'heart', title: tx('screens.LandingPage.39'), text: tx('screens.LandingPage.40') },
    ] as { icon: IconName; title: string; text: string }[],
  },
  player: {
    title: tx('screens.LandingPage.41'),
    items: [
      { icon: 'card', title: tx('screens.LandingPage.42'), text: tx('screens.LandingPage.43') },
      { icon: 'career', title: tx('screens.LandingPage.44'), text: tx('screens.LandingPage.45') },
      { icon: 'bolt', title: tx('screens.LandingPage.46'), text: tx('screens.LandingPage.47') },
    ] as { icon: IconName; title: string; text: string }[],
  },
  privacy: {
    title: tx('screens.LandingPage.48'),
    items: [
      tx('screens.LandingPage.49'),
      tx('screens.LandingPage.50'),
    ],
  },
  final: { title: tx('screens.LandingPage.51'), text: tx('screens.LandingPage.52'), signup: tx('screens.LandingPage.7'), login: tx('screens.LandingPage.53') },
  footer: { terms: tx('screens.LandingPage.54'), privacy: tx('screens.LandingPage.55'), tagline: tx('screens.LandingPage.56') },
  shotAlt: {
    coach: tx('screens.LandingPage.57'),
    parent: tx('screens.LandingPage.58'),
    player: tx('screens.LandingPage.59'),
  } as Record<string, string>,
};

const goAuth = (to: 'login' | 'signup') => {
  window.location.hash = to;
};

export function LandingPage() {
  useEffect(() => {
    const prev = document.title;
    document.title = tx('screens.LandingPage.60');
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <div className="lp" dir={textDir()}>
      <a className="lp-skip" href="#lp-main" onClick={(e) => { e.preventDefault(); document.getElementById('lp-main')?.focus(); }}>{COPY.skip}</a>
      <header className="lp-top">
        <Logo height={34} tone="white" />
        <nav aria-label={tx('screens.LandingPage.61')} className="lp-top-nav">
          <button type="button" className="lp-btn ghost" onClick={() => goAuth('login')}>{COPY.nav.login}</button>
          <button type="button" className="lp-btn primary small" onClick={() => goAuth('signup')}>{COPY.nav.signup}</button>
        </nav>
      </header>

      <main id="lp-main" tabIndex={-1}>
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-hero-text">
            <p className="lp-kicker">{COPY.hero.kicker}</p>
            <h1 id="lp-title">{COPY.hero.title}</h1>
            <p className="lp-lead">{COPY.hero.lead}</p>
            <div className="lp-cta">
              <a className="lp-btn primary" href="#lp-demos" onClick={(e) => { e.preventDefault(); const el = document.getElementById('lp-demos'); el?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }); }}>
                {COPY.hero.tryDemo}
              </a>
              <button type="button" className="lp-btn outline" onClick={() => goAuth('signup')}>{COPY.hero.signup}</button>
            </div>
            <p className="lp-note"><Icon name="check" size={16} /> {COPY.hero.note}</p>
            <p className="lp-note"><Icon name="ball" size={16} /> {COPY.hero.sports}</p>
          </div>
          <div className="lp-hero-shots" aria-hidden="true">
            <img src="./landing/parent.webp" alt="" width={390} height={844} className="lp-shot back" />
            <img src="./landing/coach.webp" alt="" width={390} height={844} className="lp-shot front" />
          </div>
        </section>

        <section id="lp-demos" className="lp-section" aria-labelledby="lp-demos-title" tabIndex={-1}>
          <h2 id="lp-demos-title">{COPY.demos.title}</h2>
          <p className="lp-sub">{COPY.demos.lead}</p>
          <ul className="lp-demo-grid">
            {COPY.demos.cards.map((c) => (
              <li key={c.mode} className="lp-demo">
                <img src={`./landing/${c.img}.webp`} alt={COPY.shotAlt[c.img]} width={390} height={844} loading="lazy" className="lp-demo-shot" />
                <div className="lp-demo-body">
                  <h3><Icon name={c.icon} size={22} /> {c.title}</h3>
                  <p>{c.text}</p>
                  <button type="button" className="lp-btn primary block" onClick={() => startStudioDemo(c.mode)}>
                    {COPY.demos.open}<span className="lp-sr">: {c.title}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <Features id="coach" title={COPY.coach.title} items={COPY.coach.items} />
        <Features id="parent" title={COPY.parent.title} items={COPY.parent.items} />
        <Features id="player" title={COPY.player.title} items={COPY.player.items} />

        <section className="lp-section lp-privacy" aria-labelledby="lp-privacy-title">
          <h2 id="lp-privacy-title"><Icon name="shield" size={26} /> {COPY.privacy.title}</h2>
          <ul>
            {COPY.privacy.items.map((t) => <li key={t}><Icon name="check" size={18} /> {t}</li>)}
          </ul>
        </section>

        <section className="lp-section lp-final" aria-labelledby="lp-final-title">
          <h2 id="lp-final-title">{COPY.final.title}</h2>
          <p className="lp-sub">{COPY.final.text}</p>
          <div className="lp-cta center">
            <button type="button" className="lp-btn primary" onClick={() => goAuth('signup')}>{COPY.final.signup}</button>
            <button type="button" className="lp-btn outline" onClick={() => goAuth('login')}>{COPY.final.login}</button>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <Logo height={24} tone="white" />
        <p>{COPY.footer.tagline}</p>
        <nav aria-label={tx('screens.LandingPage.62')}>
          <a href="#terms">{COPY.footer.terms}</a>
          <a href="#privacy">{COPY.footer.privacy}</a>
        </nav>
      </footer>
    </div>
  );
}

function Features({ id, title, items }: { id: string; title: string; items: { icon: IconName; title: string; text: string }[] }) {
  return (
    <section className="lp-section" aria-labelledby={`lp-${id}-title`}>
      <h2 id={`lp-${id}-title`}>{title}</h2>
      <ul className={items.length === 4 ? 'lp-feat-grid four' : 'lp-feat-grid'}>
        {items.map((f) => (
          <li key={f.title} className="lp-feat">
            <span className="lp-feat-ic" aria-hidden="true"><Icon name={f.icon} size={22} /></span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
