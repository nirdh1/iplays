import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import {
  ago, cardLabel, familyAccount, familyPayOptions, familyPrices, friendly, money, perSession, reportPayment, withdrawPayment,
  type FamilyAccount, type FamilyPrices, type PayOptions, type ReportMethod,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale());
const methodName: Record<ReportMethod, string> = { bit: tx('studio.family.Cards.0'), paybox: 'PayBox', cash: tx('studio.family.Cards.1') };

/**
 * Punch cards and balance with each coach, as the coach recorded them, and how to pay the coach
 * (Bit, PayBox or cash, as the coach set up). iPlays never touches the money: the family pays the
 * coach directly and reports it, and the coach confirms. Hidden when there is nothing to show.
 */
export function FamilyCards({ playerId }: { playerId: string }) {
  const [list, setList] = useState<FamilyAccount[]>([]);
  const [pay, setPay] = useState<PayOptions[]>([]);
  const [prices, setPrices] = useState<FamilyPrices[]>([]);
  const load = useCallback(() => {
    familyPrices(playerId).then(setPrices);
    familyAccount(playerId).then(setList).catch(() => setList([]));
    familyPayOptions(playerId).then(setPay).catch(() => setPay([]));
  }, [playerId]);
  useEffect(load, [load]);

  const priced = prices.filter((x) => x.single != null || x.cards.length > 0);
  const names = [...new Set([...list.map((a) => a.business_name), ...pay.map((p) => p.business_name), ...priced.map((x) => x.business_name)])];
  if (!names.length) return null;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <b style={{ fontSize: 16 }}>{tx('studio.family.Cards.2')}</b>
      {names.map((name) => {
        const a = list.find((x) => x.business_name === name);
        const p = pay.find((x) => x.business_name === name);
        const pr = priced.find((x) => x.business_name === name);
        return (
          <div key={name} style={{ display: 'grid', gap: 8 }}>
            <div className="st-row" style={{ alignItems: 'center' }}>
              <span className="grow" style={{ display: 'grid', gap: 2 }}>
                <b>{name}</b>
                {a && (
                  <span className="st-mut">
                    {a.cards_open > 0
                      ? <>{tx('studio.family.Cards.3')}{' '}<b className="st-num" style={{ color: 'var(--st-ink)' }}>{a.sessions_left}</b>{a.card_total && a.cards_open === 1 ? tx('studio.family.Cards.4', { v0: a.card_total }) : ''}{' '}{tx('studio.family.Cards.5')}{a.next_expiry ? tx('studio.family.Cards.6', { v0: dayLabel(a.next_expiry) }) : ''}</>
                      : tx('studio.family.Cards.7')}
                  </span>
                )}
              </span>
              {a && (a.balance >= 0.5 ? <span className="st-tag red">{tx('studio.family.Cards.8')}{' '}<bdi dir="ltr">{money(a.balance)}</bdi></span>
                : a.balance <= -0.5 ? <span className="st-tag sky">{tx('studio.family.Cards.9')}{' '}<bdi dir="ltr">{money(-a.balance)}</bdi></span>
                : <span className="st-tag sky">{tx('studio.family.Cards.10')}</span>)}
            </div>
            {pr && <PriceLines prices={pr} />}
            {p && <PayCoach playerId={playerId} opts={p} due={a && a.balance >= 0.5 ? a.balance : null} onChange={load} />}
          </div>
        );
      })}
      <small className="st-mut">{tx('studio.family.Cards.11')}</small>
    </section>
  );
}

/** The coach's price list: one session and the punch cards he offers. */
function PriceLines({ prices }: { prices: FamilyPrices }) {
  return (
    <div style={{ display: 'grid', gap: 4 }} aria-label={tx('studio.family.Cards.12', { v0: prices.business_name })}>
      <span className="st-mut" style={{ fontWeight: 700 }}>{tx('studio.family.Cards.13')}</span>
      {prices.single != null && <span className="st-mut">{tx('studio.family.Cards.14')}{' '}<bdi dir="ltr">{money(prices.single)}</bdi></span>}
      {prices.cards.map((c) => (
        <span key={c.id} className="st-mut">{tx('studio.family.Cards.15')}{' '}{cardLabel(c)} · {perSession(c)}{' '}{tx('studio.family.Cards.16')}</span>
      ))}
      {prices.cards.length > 0 && <small className="st-mut">{tx('studio.family.Cards.17')}</small>}
    </div>
  );
}

function PayCoach({ playerId, opts, due, onChange }: { playerId: string; opts: PayOptions; due: number | null; onChange: () => void }) {
  const methods = ([['bit', !!opts.bit_phone], ['paybox', !!opts.paybox_url], ['cash', opts.cash]] as [ReportMethod, boolean][])
    .filter(([, on]) => on).map(([m]) => m);
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<ReportMethod | null>(null);
  const [amount, setAmount] = useState(due != null ? String(Math.round(due)) : '');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const pending = opts.pending ?? [];
  if (!methods.length && !pending.length) return null;

  const close = () => { setOpen(false); setMethod(null); setCopied(false); setError(''); setNote(''); };
  const n = Number(amount.replace(',', '.'));
  const amountOk = Number.isFinite(n) && n > 0 && n <= 10000;

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {pending.map((r) => (
        <div key={r.id} className="st-row" style={{ alignItems: 'center' }}>
          <span className="grow st-mut">{tx('studio.family.Cards.18')}{' '}<bdi dir="ltr">{money(Number(r.amount))}</bdi>{' '}{tx('studio.family.Cards.19')}{methodName[r.method]} · {ago(r.reported_at)}</span>
          <span className="st-tag amber">{tx('studio.family.Cards.20')}</span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }}
            onClick={async () => { await withdrawPayment(r.id).catch(() => undefined); onChange(); }}>{tx('studio.family.Cards.21')}</button>
        </div>
      ))}
      {sent && !open && <span className="st-tag sky" style={{ justifySelf: 'start' }}><Icon name="check" size={14} />{' '}{tx('studio.family.Cards.22')}</span>}
      {!open ? (
        methods.length > 0 && (
          <button type="button" className="st-btn line" onClick={() => { setOpen(true); setSent(false); if (methods.length === 1) setMethod(methods[0]); }}>
            <Icon name="wallet" size={16} />{' '}{tx('studio.family.Cards.23')}
          </button>
        )
      ) : (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          if (!method) return setError(tx('studio.family.Cards.24'));
          if (!amountOk) return setError(tx('studio.family.Cards.25'));
          setBusy(true);
          setError('');
          try {
            await reportPayment(opts.business_id, playerId, Math.round(n * 100) / 100, method, note.trim());
            close();
            setSent(true);
            onChange();
          } catch (x) {
            setError(friendly(x));
          } finally {
            setBusy(false);
          }
        }}>
          <label>{tx('studio.family.Cards.26')}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontFamily: 'var(--st-fig)', fontSize: 22, fontWeight: 700 }} /></label>
          <div role="radiogroup" aria-label={tx('studio.family.Cards.27')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {methods.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} className={method === m ? 'st-toggle on' : 'st-toggle'}
                onClick={() => { setMethod(m); setCopied(false); }}>{methodName[m]}</button>
            ))}
          </div>
          {method === 'bit' && opts.bit_phone && (
            <div className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="grow">{tx('studio.family.Cards.28')}{' '}<b dir="ltr" className="st-num" style={{ whiteSpace: 'nowrap' }}>{opts.bit_phone}</b></span>
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }}
                onClick={() => navigator.clipboard?.writeText(opts.bit_phone!.replace(/[^0-9+]/g, '')).then(() => setCopied(true)).catch(() => undefined)}>
                {copied ? tx('studio.family.Cards.29') : tx('studio.family.Cards.30')}
              </button>
            </div>
          )}
          {method === 'paybox' && opts.paybox_url && (
            <a className="st-btn line" href={opts.paybox_url} target="_blank" rel="noopener noreferrer">{tx('studio.family.Cards.31')}</a>
          )}
          {method === 'cash' && <span className="st-mut">{tx('studio.family.Cards.32')}</span>}
          {method && (
            <>
              <label>{tx('studio.family.Cards.33')}<input maxLength={200} placeholder={tx('studio.family.Cards.34')} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <span className="st-mut">{tx('studio.family.Cards.35')}</span>
            </>
          )}
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy || !method}>{busy ? tx('studio.family.Cards.36') : tx('studio.family.Cards.37')}</button>
            <button type="button" className="st-btn plain" onClick={close}>{tx('studio.family.Cards.38')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
