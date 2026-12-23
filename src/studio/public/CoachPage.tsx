import { Logo } from '../../components/Logo';
import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { cardLabel, fmtDay, fmtTime, friendly, money, publicCoach, sendTrialRequest, sportLabels, waLink, type PublicCoach } from '../data';
import '../studio.css';
import { tx } from '../../i18n';
import { textDir } from '../../i18n/format';

/** The iPlays mark, the same one the studio welcome screen uses. */
function Brand({ small }: { small?: boolean }) {
  return <Logo height={small ? 26 : 34} tone="white" />;
}

/**
 * #c/<slug>: a coach's public page. Open to anyone with the link, no login. The content is the
 * coach's; the frame, colours and mark are iPlays. Nothing here touches the app's own home.
 */
export function CoachPage({ slug }: { slug: string }) {
  const [c, setC] = useState<PublicCoach | null | undefined>(undefined);
  useEffect(() => {
    document.title = 'iPlays';
    publicCoach(slug).then((x) => {
      setC(x);
      if (x) document.title = `${x.name} · iPlays`;
    }).catch(() => setC(null));
  }, [slug]);

  return (
    <div className="st" dir={textDir()}>
      <div style={{ maxWidth: 560, margin: '0 auto', padding: 'calc(env(safe-area-inset-top, 0px) + 16px) 16px 32px', display: 'grid', gap: 14 }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Brand />
          <span className="st-tag muted">{tx('studio.public.CoachPage.0')}</span>
        </header>
        <div role="main" style={{ display: 'grid', gap: 14 }}>
        {c === undefined ? (
          <div className="st-empty" aria-busy="true">{tx('studio.public.CoachPage.1')}</div>
        ) : c === null ? (
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <h1 style={{ margin: 0, fontSize: 22 }}>{tx('studio.public.CoachPage.2')}</h1>
            <span className="st-mut">{tx('studio.public.CoachPage.3')}</span>
          </section>
        ) : <Content c={c} />}
        </div>
        <footer style={{ display: 'grid', justifyItems: 'center', gap: 6, marginTop: 10 }}>
          <a href="#studio" style={{ color: 'inherit', textDecoration: 'none', display: 'grid', justifyItems: 'center', gap: 4 }}>
            <small className="st-mut">{tx('studio.public.CoachPage.4')}</small>
            <Brand small />
          </a>
          <small className="st-mut" style={{ textAlign: 'center' }}>{tx('studio.public.CoachPage.5')}</small>
        </footer>
      </div>
    </div>
  );
}

function Content({ c }: { c: PublicCoach }) {
  const sport = sportLabels.find(([id]) => id === c.sport)?.[1] ?? '';
  const initials = c.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  return (
    <>
      <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span aria-hidden="true" style={{ width: 64, height: 64, borderRadius: 18, background: 'rgba(0,0,0,.3)', border: '1px solid rgba(255,255,255,.18)', display: 'grid', placeItems: 'center', fontSize: 26, fontWeight: 900, flex: 'none' }}>{initials}</span>
          <div style={{ display: 'grid', gap: 2 }}>
            <h1 style={{ margin: 0, fontSize: 26, lineHeight: 1.15 }}>{c.name}</h1>
            <small>{[sport && tx('studio.public.CoachPage.6', { v0: sport }), c.area].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        {c.bio && <p style={{ margin: 0, whiteSpace: 'pre-line', lineHeight: 1.55 }}>{c.bio}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {c.price != null && <span className="st-tag sky">{tx('studio.public.CoachPage.7')}{' '}{money(Number(c.price))}</span>}
          {(c.cards ?? []).map((k) => <span key={k.id} className="st-tag sky">{cardLabel({ ...k, price: Number(k.price) })}</span>)}
          <span className="st-tag muted">{c.minutes}{' '}{tx('studio.public.CoachPage.8')}</span>
          {c.trial_on && <span className="st-tag gold">{c.trial_price == null || Number(c.trial_price) === 0 ? tx('studio.public.CoachPage.9') : tx('studio.public.CoachPage.10', { v0: money(Number(c.trial_price)) })}</span>}
        </div>
        {c.phone && (
          <a className="st-btn line-dark" href={waLink(c.phone, tx('studio.public.CoachPage.11', { v0: c.name }))} target="_blank" rel="noopener noreferrer">
            <Icon name="whatsapp" size={18} />{' '}{tx('studio.public.CoachPage.12')}
          </a>
        )}
      </section>
      {c.trial_on ? <TrialForm c={c} /> : (
        <section className="st-card"><span className="st-mut">{tx('studio.public.CoachPage.13')}</span></section>
      )}
    </>
  );
}

function TrialForm({ c }: { c: PublicCoach }) {
  const year = new Date().getFullYear();
  const [f, setF] = useState({ parent: '', phone: '', child: '', birth: '', slot: '', note: '', adult: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  if (done)
    return (
      <section className="st-card" style={{ display: 'grid', gap: 8 }} role="status">
        <h2 style={{ margin: 0 }}><Icon name="check" size={20} />{' '}{tx('studio.public.CoachPage.14')}</h2>
        <span className="st-mut">{c.name}{' '}{tx('studio.public.CoachPage.15')}{' '}{f.phone}.</span>
      </section>
    );
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.public.CoachPage.16')}</h2>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const birth = f.birth.trim() ? Number(f.birth) : null;
        if (f.parent.trim().length < 2 || !f.child.trim()) return setError(tx('studio.public.CoachPage.17'));
        if (!/^[0-9+\- ]{9,20}$/.test(f.phone.trim())) return setError(tx('studio.public.CoachPage.18'));
        if (birth !== null && (!Number.isInteger(birth) || birth < 1940 || birth > year)) return setError(tx('studio.public.CoachPage.19'));
        if (!f.adult) return setError(tx('studio.public.CoachPage.20'));
        setBusy(true);
        try {
          await sendTrialRequest({ slug: c.slug, parent: f.parent.trim(), phone: f.phone.trim(), child: f.child.trim(), birthYear: birth, preferred: f.slot || null, note: f.note.trim(), adult: f.adult });
          setDone(true);
        } catch (x) {
          setError(friendly(x));
        } finally {
          setBusy(false);
        }
      }}>
        <div className="st-grid2">
          <label>{tx('studio.public.CoachPage.21')}<input maxLength={80} autoComplete="name" value={f.parent} onChange={set('parent')} /></label>
          <label>{tx('studio.public.CoachPage.22')}<input dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="050-0000000" value={f.phone} onChange={set('phone')} /></label>
        </div>
        <div className="st-grid2">
          <label>{tx('studio.public.CoachPage.23')}<input maxLength={60} placeholder={tx('studio.public.CoachPage.24')} value={f.child} onChange={set('child')} /></label>
          <label>{tx('studio.public.CoachPage.25')}<input inputMode="numeric" maxLength={4} placeholder="2014" value={f.birth} onChange={set('birth')} /></label>
        </div>
        {c.slots.length > 0 && (
          <div style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 14 }}>{tx('studio.public.CoachPage.26')}</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {c.slots.map((s) => (
                <button key={s.starts_at} type="button" className={f.slot === s.starts_at ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.slot === s.starts_at}
                  onClick={() => setF((o) => ({ ...o, slot: o.slot === s.starts_at ? '' : s.starts_at }))}>
                  {fmtDay(s.starts_at)} · <bdi dir="ltr">{fmtTime(s.starts_at)}</bdi>
                </button>
              ))}
            </div>
          </div>
        )}
        <label>{tx('studio.public.CoachPage.27')}<input maxLength={300} placeholder={tx('studio.public.CoachPage.28')} value={f.note} onChange={set('note')} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
          <input type="checkbox" checked={f.adult} onChange={(e) => setF((o) => ({ ...o, adult: e.target.checked }))} style={{ width: 20, height: 20 }} />
          {tx('studio.public.CoachPage.29')}
        </label>
        <ErrorLine text={error} />
        <button className="st-btn big" disabled={busy}>{busy ? tx('studio.public.CoachPage.30') : tx('studio.public.CoachPage.31')}</button>
        <small className="st-mut">{tx('studio.public.CoachPage.32')}{c.name}{tx('studio.public.CoachPage.33')}</small>
      </form>
    </section>
  );
}
