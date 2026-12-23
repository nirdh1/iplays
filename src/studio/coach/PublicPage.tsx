import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import {
  addTrainee, fmtDay, fmtTime, friendly, publicLink, publicPage, savePublicPage, saveTraineeDetails, setTrialStatus, suggestSlug, traineeLink, trialRequests, waLink,
  type Business, type PublicPage, type TrialRequest, type TrialStatus,
} from '../data';
import { siteBase } from '../../lib/native';
import { tx } from '../../i18n';

/** Settings card: the coach's public page, its address, what it shows, and the trial offer. */
export function PublicPageCard({ business }: { business: Business }) {
  const [page, setPage] = useState<PublicPage | null | undefined>(undefined);
  const [f, setF] = useState<PublicPage & { price: string }>({
    slug: '', published: false, area: '', show_phone: false, show_price: true, trial_on: true, trial_price: null, price: '',
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    publicPage(business.id).then((p) => {
      setPage(p);
      setF(p ? { ...p, price: p.trial_price != null ? String(p.trial_price) : '' } : { slug: suggestSlug(business.name), published: false, area: '', show_phone: false, show_price: true, trial_on: true, trial_price: null, price: '' });
    });
  }, [business.id, business.name]);
  if (page === undefined) return null;
  const link = page?.slug ? publicLink(page.slug) : '';
  const check = (k: 'published' | 'show_phone' | 'show_price' | 'trial_on', label: string) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
      <input type="checkbox" checked={f[k]} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, [k]: e.target.checked })); }} style={{ width: 20, height: 20 }} />
      {label}
    </label>
  );
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.coach.PublicPage.0')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="external" size={20} />
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.PublicPage.0')}</h2>
        {page?.published ? <span className="st-tag sky">{tx('studio.coach.PublicPage.1')}</span> : <span className="st-tag muted">{tx('studio.coach.PublicPage.2')}</span>}
      </div>
      <span className="st-mut">{tx('studio.coach.PublicPage.3')}</span>
      <form className="st-form" onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const slug = f.slug.trim().toLowerCase();
        const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
        if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(slug)) return setError(tx('studio.coach.PublicPage.4'));
        if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError(tx('studio.coach.PublicPage.5'));
        setBusy(true);
        try {
          const next: PublicPage = { slug, published: f.published, area: f.area.trim(), show_phone: f.show_phone, show_price: f.show_price, trial_on: f.trial_on, trial_price: price };
          await savePublicPage(business.id, next);
          setPage(next);
          setMsg(tx('studio.coach.PublicPage.6'));
        } catch (x) {
          setError(friendly(x));
        } finally {
          setBusy(false);
        }
      }}>
        <label>{tx('studio.coach.PublicPage.7')}
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }} dir="ltr">
            <span className="st-mut" style={{ whiteSpace: 'nowrap' }}>#c/</span>
            <input dir="ltr" maxLength={40} value={f.slug} aria-label={tx('studio.coach.PublicPage.7')} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })); }} />
          </span>
        </label>
        <label>{tx('studio.coach.PublicPage.8')}<input maxLength={120} placeholder={tx('studio.coach.PublicPage.9')} value={f.area} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, area: e.target.value })); }} /></label>
        {check('show_price', tx('studio.coach.PublicPage.10'))}
        {check('show_phone', tx('studio.coach.PublicPage.11'))}
        {check('trial_on', tx('studio.coach.PublicPage.12'))}
        {f.trial_on && <label>{tx('studio.coach.PublicPage.13')}<input inputMode="decimal" value={f.price} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, price: e.target.value })); }} /></label>}
        {check('published', tx('studio.coach.PublicPage.14'))}
        <ErrorLine text={error} />
        <div className="st-actions">
          <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.PublicPage.15') : tx('studio.coach.PublicPage.16')}</button>
          {msg && <span className="st-tag sky"><Icon name="check" size={14} /> {msg}</span>}
        </div>
      </form>
      {link && (
        <div style={{ display: 'grid', gap: 8 }}>
          <code dir="ltr" style={{ fontSize: 13, overflowWrap: 'anywhere', background: 'rgba(255,255,255,.05)', borderRadius: 10, padding: '8px 10px' }}>{link}</code>
          <div className="st-actions">
            <a className="st-btn line" href={link} target="_blank" rel="noopener noreferrer"><Icon name="external" size={16} />{' '}{tx('studio.coach.PublicPage.17')}</a>
            <button type="button" className="st-btn line" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* the link is shown above */ } }}>{copied ? tx('studio.coach.PublicPage.18') : tx('studio.coach.PublicPage.19')}</button>
            <a className="st-btn line" href={`https://wa.me/?text=${encodeURIComponent(tx('studio.coach.PublicPage.20', { v0: business.name, v1: link }))}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.PublicPage.21')}</a>
          </div>
          {!page?.published && <small className="st-mut">{tx('studio.coach.PublicPage.22')}</small>}
        </div>
      )}
    </section>
  );
}

const statusLabel: Record<TrialStatus, string> = { new: tx('studio.coach.PublicPage.23'), contacted: tx('studio.coach.PublicPage.24'), joined: tx('studio.coach.PublicPage.25'), closed: tx('studio.coach.PublicPage.26') };

/** Dashboard card: trial requests from the public page. Hidden when there are none. */
export function TrialInbox({ business }: { business: Business }) {
  const [rows, setRows] = useState<TrialRequest[] | null>(null);
  const [all, setAll] = useState(false);
  const [hasPage, setHasPage] = useState(true);
  const load = useCallback(() => { trialRequests(business.id).then(setRows); }, [business.id]);
  const [busy, setBusy] = useState('');
  const [joined, setJoined] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  /** Someone who is not the coach's trainee yet: add the child, keep the parent's name and phone, make a personal link. */
  const approve = async (r: TrialRequest) => {
    setBusy(r.id);
    setErr('');
    try {
      const parts = r.child_name.trim().split(/\s+/);
      const year = r.birth_year && r.birth_year >= 2000 && r.birth_year <= 2030 ? r.birth_year : null;
      const id = await addTrainee(business.id, parts[0].slice(0, 40), parts.slice(1).join(' ').slice(0, 40), year);
      await saveTraineeDetails(business.id, id, { contact_name: r.parent_name.slice(0, 80), contact_phone: r.phone.slice(0, 30), price: null, notes: r.note.slice(0, 1000) });
      const token = await traineeLink(business.id, id, 'parent');
      await setTrialStatus(r.id, 'joined');
      setJoined((j) => ({ ...j, [r.id]: `${siteBase()}#private-coach/join/${token}` }));
      load();
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy('');
    }
  };
  useEffect(load, [load]);
  useEffect(() => { publicPage(business.id).then((p) => setHasPage(!!p)); }, [business.id]);
  if (!rows) return null;
  if (rows.length === 0)
    return hasPage ? null : (
      <a className="st-todo" href="#studio/coach/settings">
        <span className="ic"><Icon name="external" size={22} /></span>
        <span className="grow"><b>{tx('studio.coach.PublicPage.27')}</b><span className="sub">{tx('studio.coach.PublicPage.28')}</span></span>
        <Icon name="chevron" size={18} />
      </a>
    );
  const open = rows.filter((r) => r.status === 'new' || r.status === 'contacted' || joined[r.id]);
  const shown = all ? rows : open;
  const fresh = rows.filter((r) => r.status === 'new').length;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.coach.PublicPage.29')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.PublicPage.29')}</h2>
        {fresh > 0 && <span className="st-tag gold">{fresh}{' '}{tx('studio.coach.PublicPage.30')}</span>}
      </div>
      {shown.length === 0 && <span className="st-mut">{tx('studio.coach.PublicPage.31')}</span>}
      {shown.map((r) => (
        <div key={r.id} className="st-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <span className="grow" style={{ display: 'grid', gap: 2 }}>
            <b>{r.child_name}{r.birth_year ? ` · ${r.birth_year}` : ''}</b>
            <span className="st-mut">{r.parent_name} · <bdi dir="ltr">{r.phone}</bdi></span>
            {r.preferred_at && <span className="st-mut">{tx('studio.coach.PublicPage.32')}{' '}{fmtDay(r.preferred_at)} {fmtTime(r.preferred_at)}</span>}
            {r.note && <span>{r.note}</span>}
            <small className="st-mut">{tx('studio.coach.PublicPage.33')}{' '}{fmtDay(r.created_at)} · {statusLabel[r.status]}</small>
            {joined[r.id] && (
              <span style={{ display: 'grid', gap: 6, marginTop: 6 }}>
                <span className="st-tag" style={{ justifySelf: 'start' }}>{r.child_name}{' '}{tx('studio.coach.PublicPage.34')}</span>
                <a className="st-btn" style={{ minHeight: 36, justifySelf: 'start' }} href={waLink(r.phone, tx('studio.coach.PublicPage.35', { v0: r.parent_name, v1: business.name, v2: r.child_name, v3: joined[r.id] }))} target="_blank" rel="noopener noreferrer">
                  <Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.PublicPage.36')}
                </a>
              </span>
            )}
          </span>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <a className="st-btn line" style={{ minHeight: 36 }} href={waLink(r.phone, tx('studio.coach.PublicPage.37', { v0: r.parent_name, v1: business.name, v2: r.child_name }))} target="_blank" rel="noopener noreferrer"
              onClick={() => { if (r.status === 'new') setTrialStatus(r.id, 'contacted').then(load, () => undefined); }}><Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.PublicPage.38')}</a>
            {r.status !== 'joined' && <button type="button" className="st-btn" style={{ minHeight: 36 }} disabled={busy === r.id} onClick={() => void approve(r)}>{busy === r.id ? tx('studio.coach.PublicPage.39') : tx('studio.coach.PublicPage.40')}</button>}
            {r.status !== 'closed' && <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setTrialStatus(r.id, 'closed').then(load, () => undefined)}>{tx('studio.coach.PublicPage.41')}</button>}
          </span>
        </div>
      ))}
      {rows.length > open.length && (
        <button type="button" className="st-btn plain" style={{ justifySelf: 'start' }} onClick={() => setAll((a) => !a)}>{all ? tx('studio.coach.PublicPage.42') : tx('studio.coach.PublicPage.43')}</button>
      )}
      <ErrorLine text={err} />
      <small className="st-mut">{tx('studio.coach.PublicPage.44')}</small>
    </section>
  );
}
