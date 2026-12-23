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

type IconName = Parameters<typeof Icon>[0]['name'];

const COPY = {
  skip: 'דילוג לתוכן הראשי',
  nav: { login: 'כניסה', signup: 'הרשמה' },
  hero: {
    kicker: 'למאמנים פרטיים, להורים ולשחקנים',
    title: 'כל האימונים, ההתקדמות והמשפחה. במקום אחד.',
    lead: 'iPlays מסדרת למאמן את הלוח, הנוכחות והתשלומים, נותנת להורים יומן אחד לכל הילדים, ולשחקן כרטיס שחקן משלו שמראה איך הוא משתפר.',
    tryDemo: 'לנסות בלי הרשמה',
    signup: 'הרשמה חינם',
    note: 'חינם. בלי כרטיס אשראי.',
    sports: 'כדורגל וכדורסל, וגם ענפים נוספים',
  },
  demos: {
    title: 'לנסות עכשיו, בלי הרשמה',
    lead: 'בחרו תפקיד ותיכנסו לאפליקציה עצמה. כל הנתונים בהדגמה בדויים, ושום דבר לא נשמר.',
    open: 'פתיחת ההדגמה',
    cards: [
      { mode: 'coach', icon: 'whistle', title: 'אני מאמן', text: 'לוח אימונים שהמתאמנים נרשמים אליו לבד, נוכחות בלחיצה, כרטיסיות ותשלומים, הודעות ותוכניות אימון.', img: 'coach' },
      { mode: 'parent', icon: 'family', title: 'אני הורה', text: 'שני ילדים, שני ענפים, יומן אחד. הרשמה לאימונים, טרמפים, הצהרת בריאות ודיווח תשלום.', img: 'parent' },
      { mode: 'player', icon: 'star', title: 'אני שחקן', text: 'כרטיס שחקן עם מספר וסטטיסטיקה, מדידות ויעדים, משימות מהמאמן והתקדמות לאורך העונה.', img: 'player' },
    ] as { mode: DemoMode; icon: IconName; title: string; text: string; img: string }[],
  },
  coach: {
    title: 'למאמן: פחות וואטסאפ, יותר אימון',
    items: [
      { icon: 'calendar', title: 'לוח אימונים והרשמה עצמית', text: 'מפרסמים אימונים קבוצתיים, אישיים וקבועים. המתאמנים נרשמים לבד, עם מגבלת מקומות ורשימת המתנה.' },
      { icon: 'check', title: 'נוכחות בלחיצה', text: 'מסמנים מי הגיע תוך כדי אימון, ורואים רצף ונוכחות לכל שחקן.' },
      { icon: 'wallet', title: 'כרטיסיות ותשלומים', text: 'כרטיסיות שמתעדכנות לבד, יתרות, ודיווחי תשלום מההורים לאישור שלכם.' },
      { icon: 'message', title: 'הודעות ותזכורות', text: 'הודעה לכל המתאמנים, לקבוצה או לאימון אחד, ותזכורות שיוצאות לבד.' },
      { icon: 'clipboard', title: 'תרגילים ותוכניות אימון', text: 'ספריית תרגילים עם שרטוט על מגרש, ותוכנית אימון שמצמידים לאימון.' },
      { icon: 'external', title: 'עמוד מאמן ציבורי', text: 'עמוד משלכם עם קישור לשיתוף, שבו הורים מבקשים אימון ניסיון.' },
    ] as { icon: IconName; title: string; text: string }[],
  },
  parent: {
    title: 'להורה: כל הילדים, יומן אחד',
    items: [
      { icon: 'team', title: 'כל הילדים במקום אחד', text: 'עוברים בין הילדים בלחיצה, גם כשכל אחד בענף אחר ואצל מאמן אחר.' },
      { icon: 'calendar', title: 'אימונים ומשחקים ביחד', text: 'אימונים אישיים, אימוני קבוצה ומשחקים באותו יומן, עם ניווט למגרש.' },
      { icon: 'car', title: 'טרמפים', text: 'מבקשים טרמף או מציעים מקום ברכב להורים אחרים באותו אימון.' },
      { icon: 'heart', title: 'הצהרת בריאות', text: 'חותמים פעם בשנה. המאמן רואה שהיא חתומה, ואת התשובות רק אם סומן "כן".' },
    ] as { icon: IconName; title: string; text: string }[],
  },
  player: {
    title: 'לשחקן: להרגיש מקצוען',
    items: [
      { icon: 'card', title: 'כרטיס שחקן', text: 'מספר, עמדה, קבוצה ונוכחות, בעיצוב של כרטיס שחקן אמיתי.' },
      { icon: 'career', title: 'רואים את ההתקדמות', text: 'מדידות כמו ספרינט וג׳אגלינג לאורך זמן, ויעדים שמסמנים כשמגיעים אליהם.' },
      { icon: 'bolt', title: 'משימות מהמאמן', text: 'תרגילים לבית עם מספר חזרות, ומשוב אחרי האימון.' },
    ] as { icon: IconName; title: string; text: string }[],
  },
  privacy: {
    title: 'ההורה שומר על המידע של הילד',
    items: [
      'חשבון של ילד נפתח בידי הורה או באישורו.',
      'מדידות הגוף נשארות במשפחה, אלא אם בוחרים לשתף אותן עם המאמן.',
    ],
  },
  final: { title: 'מוכנים להתחיל?', text: 'פותחים חשבון בדקה, או מציצים קודם בהדגמה.', signup: 'הרשמה חינם', login: 'כבר יש לי חשבון' },
  footer: { terms: 'תנאי שימוש', privacy: 'מדיניות פרטיות', tagline: 'המשחק שלהם. העולם שלך.' },
  shotAlt: {
    coach: 'מסך הבית של המאמן בהדגמה: האימון של היום, מתאמנים רשומים ונוכחות',
    parent: 'מסך הבית של ההורה בהדגמה: השבוע של הילד, אימונים ומשחקים',
    player: 'כרטיס השחקן בהדגמה: מספר חולצה, עמדה ונוכחות',
  } as Record<string, string>,
};

const goAuth = (to: 'login' | 'signup') => {
  window.location.hash = to;
};

export function LandingPage() {
  useEffect(() => {
    const prev = document.title;
    document.title = 'iPlays · אימונים, התקדמות ומשפחה במקום אחד';
    return () => {
      document.title = prev;
    };
  }, []);

  return (
    <div className="lp" dir="rtl">
      <a className="lp-skip" href="#lp-main" onClick={(e) => { e.preventDefault(); document.getElementById('lp-main')?.focus(); }}>{COPY.skip}</a>
      <header className="lp-top">
        <Logo height={34} tone="white" />
        <nav aria-label="חשבון" className="lp-top-nav">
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
        <nav aria-label="מידע משפטי">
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
