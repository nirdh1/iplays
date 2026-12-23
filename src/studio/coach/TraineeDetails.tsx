import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { friendly, saveTraineeDetails, traineeDetails, traineeFamily, traineeLink, type TraineeDetails } from '../data';
import { siteBase } from '../../lib/native';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const empty: TraineeDetails = { contact_name: '', contact_phone: '', price: null, notes: '' };
const waPhone = (p: string) => {
  const d = p.replace(/[^\d]/g, '');
  return d.startsWith('0') ? `972${d.slice(1)}` : d;
};

/** The coach's private card for one trainee: who to call, the agreed price, notes. Families never see it. */
export function TraineeDetailsCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [d, setD] = useState<TraineeDetails | null | undefined>(undefined);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ contact_name: '', contact_phone: '', price: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    traineeDetails(business, playerId).then((x) => setD(x)).catch(() => setD(null));
  }, [business, playerId]);
  const open = () => {
    const x = d ?? empty;
    setF({ contact_name: x.contact_name, contact_phone: x.contact_phone, price: x.price != null ? String(x.price) : '', notes: x.notes });
    setError('');
    setEdit(true);
  };
  if (d === undefined) return <section className="st-card"><Loading /></section>;
  const x = d ?? empty;
  const nothing = !x.contact_name && !x.contact_phone && x.price == null && !x.notes;

  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.TraineeDetails.0')}</h2>
        {!edit && <button type="button" className="st-btn line" style={{ minHeight: 36 }} onClick={open}><Icon name="edit" size={16} />{' '}{tx('studio.coach.TraineeDetails.1')}</button>}
      </div>
      {!edit ? (
        nothing ? (
          <span className="st-mut">{tx('studio.coach.TraineeDetails.2')}</span>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {(x.contact_name || x.contact_phone) && (
              <div className="st-row">
                <span className="grow" style={{ display: 'grid' }}>
                  <b>{x.contact_name || tx('studio.coach.TraineeDetails.3')}</b>
                  {x.contact_phone && <span className="st-mut" dir="ltr" style={{ textAlign: 'right' }}>{x.contact_phone}</span>}
                </span>
                {x.contact_phone && <a className="st-btn line" style={{ minHeight: 36 }} href={`tel:${x.contact_phone}`} aria-label={tx('studio.coach.TraineeDetails.4')}><Icon name="phone" size={16} /></a>}
                {x.contact_phone && <a className="st-btn line" style={{ minHeight: 36 }} href={`https://wa.me/${waPhone(x.contact_phone)}`} target="_blank" rel="noopener noreferrer" aria-label={tx('studio.coach.TraineeDetails.5')}><Icon name="whatsapp" size={16} /></a>}
              </div>
            )}
            {x.price != null && <span>{tx('studio.coach.TraineeDetails.6')}{' '}<b className="st-num">₪{Number(x.price).toLocaleString(intlLocale())}</b>{' '}{tx('studio.coach.TraineeDetails.7')}</span>}
            {x.notes && <span style={{ whiteSpace: 'pre-wrap' }}>{x.notes}</span>}
          </div>
        )
      ) : (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
          if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError(tx('studio.coach.TraineeDetails.8'));
          setBusy(true);
          setError('');
          const next = { contact_name: f.contact_name.trim(), contact_phone: f.contact_phone.trim(), price, notes: f.notes.trim() };
          try {
            await saveTraineeDetails(business, playerId, next);
            setD(next);
            setEdit(false);
          } catch (x2) {
            setError(friendly(x2));
          } finally {
            setBusy(false);
          }
        }}>
          <div className="st-grid2">
            <label>{tx('studio.coach.TraineeDetails.9')}<input maxLength={80} placeholder={tx('studio.coach.TraineeDetails.10', { v0: firstName })} value={f.contact_name} onChange={(e) => setF((o) => ({ ...o, contact_name: e.target.value }))} /></label>
            <label>{tx('studio.coach.TraineeDetails.11')}<input dir="ltr" type="tel" inputMode="tel" maxLength={30} placeholder="050-0000000" value={f.contact_phone} onChange={(e) => setF((o) => ({ ...o, contact_phone: e.target.value }))} /></label>
          </div>
          <label>{tx('studio.coach.TraineeDetails.12')}<input inputMode="decimal" value={f.price} onChange={(e) => setF((o) => ({ ...o, price: e.target.value }))} /></label>
          <label>{tx('studio.coach.TraineeDetails.13')}<textarea rows={3} maxLength={1000} placeholder={tx('studio.coach.TraineeDetails.14')} value={f.notes} onChange={(e) => setF((o) => ({ ...o, notes: e.target.value }))} /></label>
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.TraineeDetails.15') : tx('studio.coach.TraineeDetails.16')}</button>
            <button type="button" className="st-btn plain" onClick={() => setEdit(false)}>{tx('studio.coach.TraineeDetails.17')}</button>
          </div>
        </form>
      )}
      <small className="st-mut">{tx('studio.coach.TraineeDetails.18')}</small>
    </section>
  );
}

/** Personal one-use links for a child the coach added: one for the parent, one for the child. Both reach the same card. */
export function FamilyLinkCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [joined, setJoined] = useState<{ parent: boolean; self: boolean } | null | undefined>(undefined);
  useEffect(() => {
    traineeFamily(business, playerId).then((f) => setJoined(f ?? null)).catch(() => setJoined(null));
  }, [business, playerId]);
  if (!joined || (joined.parent && joined.self)) return null;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.TraineeDetails.19')}</h2>
      <span className="st-mut">{tx('studio.coach.TraineeDetails.20')}{' '}{firstName}{tx('studio.coach.TraineeDetails.21')}</span>
      <LinkRow business={business} playerId={playerId} relation="self" done={joined.self} label={tx('studio.coach.TraineeDetails.22', { v0: firstName })}
        text={(l) => tx('studio.coach.TraineeDetails.23', { v0: firstName, v1: l })} />
      <LinkRow business={business} playerId={playerId} relation="parent" done={joined.parent} label={tx('studio.coach.TraineeDetails.24')}
        text={(l) => tx('studio.coach.TraineeDetails.25', { v0: firstName, v1: l })} />
    </section>
  );
}

function LinkRow({ business, playerId, relation, done, label, text }: {
  business: string; playerId: string; relation: 'parent' | 'self'; done: boolean; label: string; text: (link: string) => string;
}) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  if (done) {
    return (
      <div className="st-row">
        <span className="grow"><b>{label}</b></span>
        <span className="st-tag sky"><Icon name="check" size={14} />{' '}{tx('studio.coach.TraineeDetails.26')}</span>
      </div>
    );
  }
  return (
    <div style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ flex: 1 }}>{label}</b>
        {!link && (
          <button type="button" className="st-btn line" style={{ minHeight: 36 }} disabled={busy} onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const token = await traineeLink(business, playerId, relation);
              setLink(`${siteBase()}#private-coach/join/${token}`);
            } catch (e) {
              setError(friendly(e));
            } finally {
              setBusy(false);
            }
          }}>{busy ? tx('studio.coach.TraineeDetails.27') : tx('studio.coach.TraineeDetails.28')}</button>
        )}
      </div>
      {link && (
        <>
          <input readOnly dir="ltr" aria-label={label} value={link} onFocus={(e) => e.currentTarget.select()} style={{ font: 'inherit', fontSize: 14, padding: 10, borderRadius: 12, border: '1px solid var(--st-line)', background: 'rgba(255,255,255,.05)', color: 'var(--st-ink)' }} />
          <div className="st-actions">
            <a className="st-btn" href={`https://wa.me/?text=${encodeURIComponent(text(link))}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.TraineeDetails.5')}</a>
            <button type="button" className="st-btn line" onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}>{copied ? tx('studio.coach.TraineeDetails.29') : tx('studio.coach.TraineeDetails.30')}</button>
          </div>
        </>
      )}
      <ErrorLine text={error} />
    </div>
  );
}
