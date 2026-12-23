import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import {
  cardLabel, deletePriceCard, friendly, money, perSession, priceList, savePriceCard, updateBusiness,
  type Business, type PriceCard, type PriceList,
} from '../data';
import { tx } from '../../i18n';

const validChoices: [number | null, string][] = [[null, tx('studio.coach.PriceList.0')], [30, tx('studio.coach.PriceList.1')], [60, tx('studio.coach.PriceList.2')], [90, tx('studio.coach.PriceList.3')], [120, tx('studio.coach.PriceList.4')], [180, tx('studio.coach.PriceList.5')], [365, tx('studio.coach.PriceList.6')]];

/**
 * The coach's price list: the price of one session and the punch cards he offers (up to 10).
 * Families of his trainees see it, and the public page shows it when "show price" is on.
 * Nothing is charged: opening a card for a trainee is done on the trainee's page, from this list.
 */
export function PriceListCard({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [list, setList] = useState<PriceList | null | undefined>(undefined);
  const [single, setSingle] = useState(business.default_price != null ? String(business.default_price) : '');
  const [edit, setEdit] = useState<PriceCard | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => { priceList(business.id).then(setList); }, [business.id]);
  useEffect(load, [load]);

  const saveSingle = async () => {
    const v = single.trim() === '' ? null : Number(single.replace(',', '.'));
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 10000)) return setError(tx('studio.coach.PriceList.7'));
    setBusy(true);
    setError('');
    try {
      onSaved(await updateBusiness(business.id, { default_price: v }));
      setMsg(tx('studio.coach.PriceList.8'));
    } catch (x) { setError(friendly(x)); } finally { setBusy(false); }
  };
  const unit = business.default_price ?? null;

  return (
    <section className="st-card" aria-label={tx('studio.coach.PriceList.9')} style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.PriceList.9')}</h2>
      <span className="st-mut">{tx('studio.coach.PriceList.10')}</span>
      <div className="st-form" style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
        <label className="grow" style={{ minWidth: 150, flex: 1 }}>{tx('studio.coach.PriceList.11')}
          <input inputMode="decimal" placeholder="150" value={single} onChange={(e) => { setMsg(''); setSingle(e.target.value); }} />
        </label>
        <button type="button" className="st-btn line" disabled={busy || single === (business.default_price != null ? String(business.default_price) : '')} onClick={() => void saveSingle()}>
          {busy ? tx('studio.coach.PriceList.12') : tx('studio.coach.PriceList.13')}
        </button>
      </div>
      {msg && <span><span className="st-tag sky"><Icon name="check" size={14} /> {msg}</span></span>}

      <b style={{ fontSize: 15 }}>{tx('studio.coach.PriceList.14')}</b>
      {list === undefined ? <Loading /> : list === null ? (
        <span className="st-mut">{tx('studio.coach.PriceList.15')}</span>
      ) : (
        <>
          {list.cards.length === 0 && edit === null && <span className="st-mut">{tx('studio.coach.PriceList.16')}</span>}
          {list.cards.map((c) => edit !== null && edit !== 'new' && edit.id === c.id ? (
            <CardForm key={c.id} business={business} card={c} unit={unit} onDone={() => { setEdit(null); load(); }} />
          ) : (
            <div key={c.id} className="st-row" style={{ alignItems: 'center', gap: 8 }}>
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{cardLabel(c)}</b>
                <span className="st-mut">{perSession(c)}{' '}{tx('studio.coach.PriceList.17')}{unit && Math.round(c.price / c.sessions) < unit ? tx('studio.coach.PriceList.18', { v0: money(unit * c.sessions - c.price) }) : ''}</span>
              </span>
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }} aria-label={tx('studio.coach.PriceList.19', { v0: cardLabel(c) })} onClick={() => setEdit(c)}><Icon name="edit" size={15} /></button>
            </div>
          ))}
          {edit === 'new' ? (
            <CardForm business={business} card={null} unit={unit} onDone={() => { setEdit(null); load(); }} />
          ) : edit === null && list.cards.length < 10 && (
            <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={() => setEdit('new')}><Icon name="plus" size={16} />{' '}{tx('studio.coach.PriceList.20')}</button>
          )}
        </>
      )}
      <ErrorLine text={error} />
    </section>
  );
}

function CardForm({ business, card, unit, onDone }: { business: Business; card: PriceCard | null; unit: number | null; onDone: () => void }) {
  const [sessions, setSessions] = useState(String(card?.sessions ?? 10));
  const [price, setPrice] = useState(card ? String(card.price) : unit ? String(unit * 10) : '');
  const [touched, setTouched] = useState(!!card);
  const [valid, setValid] = useState<number | null>(card ? card.valid_days : 120);
  const [title, setTitle] = useState(card?.title ?? '');
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const choices = validChoices.some(([d]) => d === valid) ? validChoices : [...validChoices, [valid, tx('studio.coach.PriceList.21', { v0: valid })] as [number | null, string]];
  return (
    <form className="st-form" style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
      e.preventDefault();
      const n = Number(sessions);
      const p = Number(price.replace(',', '.'));
      if (!Number.isInteger(n) || n < 2 || n > 200) return setError(tx('studio.coach.PriceList.22'));
      if (price.trim() === '' || !Number.isFinite(p) || p < 0 || p > 100000) return setError(tx('studio.coach.PriceList.7'));
      setBusy(true);
      setError('');
      try {
        await savePriceCard(business.id, { id: card?.id ?? null, sessions: n, price: Math.round(p * 100) / 100, valid_days: valid, title: title.trim() });
        onDone();
      } catch (x) { setError(friendly(x)); setBusy(false); }
    }}>
      <div className="st-grid2">
        <label>{tx('studio.coach.PriceList.23')}<input inputMode="numeric" value={sessions} onChange={(e) => {
          setSessions(e.target.value);
          if (!touched && unit && Number(e.target.value) > 0) setPrice(String(unit * Number(e.target.value)));
        }} /></label>
        <label>{tx('studio.coach.PriceList.24')}<input inputMode="decimal" value={price} onChange={(e) => { setTouched(true); setPrice(e.target.value); }} /></label>
      </div>
      <div className="st-grid2">
        <label>{tx('studio.coach.PriceList.25')}<select value={valid ?? ''} onChange={(e) => setValid(e.target.value === '' ? null : Number(e.target.value))}>
          {choices.map(([d, l]) => <option key={l} value={d ?? ''}>{l}</option>)}
        </select></label>
        <label>{tx('studio.coach.PriceList.26')}<input maxLength={60} placeholder={tx('studio.coach.PriceList.27')} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      </div>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.PriceList.12') : card ? tx('studio.coach.PriceList.13') : tx('studio.coach.PriceList.28')}</button>
        <button type="button" className="st-btn plain" disabled={busy} onClick={onDone}>{tx('studio.coach.PriceList.29')}</button>
        {card && (ask ? (
          <button type="button" className="st-btn plain" style={{ color: '#ff8f9a' }} disabled={busy} onClick={async () => {
            setBusy(true);
            try { await deletePriceCard(card.id); onDone(); } catch (x) { setError(friendly(x)); setBusy(false); }
          }}>{tx('studio.coach.PriceList.30')}</button>
        ) : (
          <button type="button" className="st-btn plain" onClick={() => setAsk(true)}>{tx('studio.coach.PriceList.31')}</button>
        ))}
      </div>
      {card && <span className="st-mut">{tx('studio.coach.PriceList.32')}</span>}
    </form>
  );
}
