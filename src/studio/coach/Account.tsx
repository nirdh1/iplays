import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import {
  addCard, addLedger, cardLabel, closeCard, friendly, isoDay, money, payMethods, priceList, punchCard, traineeAccount, traineeDetails,
  type Account, type Business, type Card, type PayMethod, type PriceCard,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale());

/** A short line on what a trainee owes: "חוב ₪300", "זכות ₪50", "מאוזן". */
export function BalanceTag({ balance }: { balance: number }) {
  if (Math.abs(balance) < 0.5) return <span className="st-tag sky">{tx('studio.coach.Account.0')}</span>;
  return balance > 0
    ? <span className="st-tag red">{tx('studio.coach.Account.1')}{' '}<bdi dir="ltr">{money(balance)}</bdi></span>
    : <span className="st-tag sky">{tx('studio.coach.Account.2')}{' '}<bdi dir="ltr">{money(-balance)}</bdi></span>;
}

/** The coach's view of one trainee's punch cards and payments. Marking attendance punches the card. */
export function AccountCard({ business, playerId, firstName }: { business: Business; playerId: string; firstName: string }) {
  const [data, setData] = useState<{ account: Account | null; cards: Card[] } | null | undefined>(undefined);
  const [agreed, setAgreed] = useState<number | null>(null);
  const [offers, setOffers] = useState<PriceCard[]>([]);
  const [mode, setMode] = useState<'' | 'card' | 'pay'>('');
  const [showOld, setShowOld] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    traineeAccount(business.id, playerId).then(setData).catch(() => setData(null));
  }, [business.id, playerId]);
  useEffect(() => {
    load();
    traineeDetails(business.id, playerId).then((d) => setAgreed(d?.price ?? null)).catch(() => undefined);
    priceList(business.id).then((l) => setOffers(l?.cards ?? []));
  }, [business.id, playerId, load]);

  if (data === undefined) return <section className="st-card"><Loading /></section>;
  if (data === null) return null;
  const a = data.account;
  const open = data.cards.filter((c) => !c.closed && c.used < c.sessions_total);
  const old = data.cards.filter((c) => c.closed || c.used >= c.sessions_total);
  const unit = agreed ?? business.default_price ?? null;
  const act = async (f: () => Promise<unknown>) => {
    setError('');
    try { await f(); load(); } catch (e) { setError(friendly(e)); }
  };

  return (
    <section className="st-card" style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.Account.3')}</h2>
        {a && <BalanceTag balance={a.balance} />}
      </div>
      {a && (a.charged > 0 || a.paid > 0) && (
        <span className="st-mut">
          {tx('studio.coach.Account.4')}{' '}<bdi dir="ltr">{money(a.charged)}</bdi>{' '}{tx('studio.coach.Account.5')}{' '}<bdi dir="ltr">{money(a.paid)}</bdi>
          {a.uncovered > 0 && tx('studio.coach.Account.6', { v0: a.uncovered === 1 ? tx('studio.coach.Account.46') : tx('studio.coach.Account.47', { v0: a.uncovered }) })}
        </span>
      )}

      {open.length === 0 && !mode && (
        <span className="st-mut">{tx('studio.coach.Account.7')}</span>
      )}
      {open.map((c) => <CardRow key={c.id} c={c} onPunch={(add) => act(() => punchCard(c.id, add))} onClose={() => act(() => closeCard(c.id))} />)}

      {mode === 'card' && (
        <NewCard unit={unit} offers={offers} onCancel={() => setMode('')} onSave={async (c) => {
          await addCard(business.id, playerId, c);
          setMode('');
          load();
        }} />
      )}
      {mode === 'pay' && (
        <NewPayment suggested={a && a.balance > 0 ? a.balance : null} firstName={firstName} onCancel={() => setMode('')} onSave={async (p) => {
          await addLedger({
            business_id: business.id, kind: 'income', category: open.length ? 'package' : 'lesson',
            amount: p.amount, occurred_on: p.date, note: p.note, player_id: playerId, method: p.method,
          });
          setMode('');
          load();
        }} />
      )}
      {!mode && (
        <div className="st-actions">
          <button type="button" className="st-btn" onClick={() => setMode('pay')}><Icon name="wallet" size={16} />{' '}{tx('studio.coach.Account.8')}</button>
          <button type="button" className="st-btn line" style={{ whiteSpace: 'nowrap' }} onClick={() => setMode('card')}><Icon name="plus" size={16} />{' '}{tx('studio.coach.Account.9')}</button>
        </div>
      )}
      <ErrorLine text={error} />

      {old.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <button type="button" className="st-btn plain" style={{ justifySelf: 'start', minHeight: 32, padding: 0 }} onClick={() => setShowOld((v) => !v)}>
            {showOld ? tx('studio.coach.Account.10') : tx('studio.coach.Account.11', { v0: old.length })}
          </button>
          {showOld && old.map((c) => (
            <div key={c.id} className="st-row">
              <span className="grow">{c.sessions_total}{' '}{tx('studio.coach.Account.12')}{' '}<bdi dir="ltr">{money(c.price)}</bdi><br /><span className="st-mut">{tx('studio.coach.Account.13')}{dayLabel(c.started_on)}{c.note ? ` · ${c.note}` : ''}</span></span>
              <span className="st-tag muted">{c.closed ? tx('studio.coach.Account.14') : tx('studio.coach.Account.15')} · {c.used}/{c.sessions_total}</span>
            </div>
          ))}
        </div>
      )}
      <small className="st-mut">{tx('studio.coach.Account.16')}</small>
    </section>
  );
}

function CardRow({ c, onPunch, onClose }: { c: Card; onPunch: (add: boolean) => void; onClose: () => void }) {
  const [ask, setAsk] = useState(false);
  const left = c.sessions_total - c.used;
  const expiring = c.expires_on && new Date(`${c.expires_on}T23:59:00`).getTime() - Date.now() < 7 * 86400000;
  return (
    <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 14, border: '1px solid var(--st-line)', background: 'rgba(255,255,255,.03)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b className="st-num" style={{ fontSize: 26 }}>{left}</b>
        <span className="grow">{tx('studio.coach.Account.17')}{' '}{c.sessions_total}</span>
        <span className="st-mut"><bdi dir="ltr">{money(c.price)}</bdi></span>
      </div>
      <div aria-label={tx('studio.coach.Account.18', { v0: c.used, v1: c.sessions_total })} style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {Array.from({ length: c.sessions_total }, (_, i) => (
          <span key={i} style={{ width: 18, height: 18, borderRadius: 6, background: i < c.used ? 'var(--st-vio)' : 'transparent', border: '1.5px solid ' + (i < c.used ? 'var(--st-vio)' : 'var(--st-line)') }} />
        ))}
      </div>
      <span className="st-mut">
        {tx('studio.coach.Account.13')}{dayLabel(c.started_on)}
        {c.expires_on && <> · {expiring ? <b style={{ color: 'var(--st-gold)' }}>{tx('studio.coach.Account.19')}{' '}{dayLabel(c.expires_on)}</b> : tx('studio.coach.Account.20', { v0: dayLabel(c.expires_on) })}</>}
        {c.note ? ` · ${c.note}` : ''}
      </span>
      <div className="st-actions" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="st-btn line" style={{ minHeight: 36, whiteSpace: 'nowrap' }} onClick={() => onPunch(true)}>{tx('studio.coach.Account.21')}</button>
        {c.manual > 0 && <button type="button" className="st-btn plain" style={{ minHeight: 36, whiteSpace: 'nowrap' }} onClick={() => onPunch(false)}>{tx('studio.coach.Account.22')}</button>}
        {ask ? (
          <button type="button" className="st-btn plain" style={{ minHeight: 36, color: '#ff8f9a' }} onClick={onClose}>{c.used ? tx('studio.coach.Account.23') : tx('studio.coach.Account.24')}</button>
        ) : (
          <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAsk(true)}>{tx('studio.coach.Account.25')}</button>
        )}
      </div>
    </div>
  );
}

function NewCard({ unit, offers, onCancel, onSave }: {
  unit: number | null; offers: PriceCard[]; onCancel: () => void;
  onSave: (c: { sessions: number; price: number; started: string; expires: string | null; note: string }) => Promise<void>;
}) {
  const first = offers[0];
  const plus = (day: string, days: number | null) => (days ? isoDay(new Date(new Date(`${day}T12:00:00`).getTime() + days * 86400000)) : '');
  const [sessions, setSessions] = useState(String(first?.sessions ?? 10));
  const [price, setPrice] = useState(first ? String(first.price) : unit ? String(unit * 10) : '');
  const [touched, setTouched] = useState(!!first);
  const [started, setStarted] = useState(isoDay(new Date()));
  const [expires, setExpires] = useState(first ? plus(isoDay(new Date()), first.valid_days) : '');
  const [note, setNote] = useState(first?.title ?? '');
  const [offer, setOffer] = useState<string | null>(first?.id ?? null);
  const choose = (c: PriceCard) => {
    setOffer(c.id); setSessions(String(c.sessions)); setPrice(String(c.price)); setTouched(true);
    setExpires(plus(started, c.valid_days)); setNote(c.title);
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = (n: string) => {
    setSessions(n);
    if (!touched && unit && Number(n) > 0) setPrice(String(unit * Number(n)));
  };
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      const n = Number(sessions);
      const p = Number(price.replace(',', '.'));
      if (!Number.isInteger(n) || n < 1 || n > 200) return setError(tx('studio.coach.Account.26'));
      if (price.trim() === '' || !Number.isFinite(p) || p < 0 || p > 100000) return setError(tx('studio.coach.Account.27'));
      if (expires && expires < started) return setError(tx('studio.coach.Account.28'));
      setBusy(true);
      setError('');
      try {
        await onSave({ sessions: n, price: Math.round(p * 100) / 100, started, expires: expires || null, note: note.trim() });
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <b>{tx('studio.coach.Account.9')}</b>
      {offers.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label={tx('studio.coach.Account.29')}>
          {offers.map((c) => (
            <button key={c.id} type="button" className={offer === c.id ? 'st-toggle on' : 'st-toggle'} aria-pressed={offer === c.id} onClick={() => choose(c)}>{cardLabel(c)}</button>
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {['4', '5', '8', '10', '12'].map((n) => (
            <button key={n} type="button" className={sessions === n ? 'st-toggle on' : 'st-toggle'} aria-pressed={sessions === n} onClick={() => pick(n)}>{n}{' '}{tx('studio.coach.Account.30')}</button>
          ))}
        </div>
      )}
      <div className="st-grid2">
        <label>{tx('studio.coach.Account.31')}<input inputMode="numeric" value={sessions} onChange={(e) => { setOffer(null); pick(e.target.value); }} /></label>
        <label>{tx('studio.coach.Account.32')}<input inputMode="decimal" value={price} onChange={(e) => { setOffer(null); setTouched(true); setPrice(e.target.value); }} /></label>
      </div>
      <div className="st-grid2">
        <label>{tx('studio.coach.Account.33')}<input type="date" value={started} onChange={(e) => {
          setStarted(e.target.value);
          const c = offers.find((x) => x.id === offer);
          if (c?.valid_days && e.target.value) setExpires(plus(e.target.value, c.valid_days));
        }} /></label>
        <label>{tx('studio.coach.Account.34')}<input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
      </div>
      <label>{tx('studio.coach.Account.35')}<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <span className="st-mut">{tx('studio.coach.Account.36')}</span>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Account.37') : tx('studio.coach.Account.38')}</button>
        <button type="button" className="st-btn plain" onClick={onCancel}>{tx('studio.coach.Account.39')}</button>
      </div>
    </form>
  );
}

function NewPayment({ suggested, firstName, onCancel, onSave }: {
  suggested: number | null; firstName: string; onCancel: () => void;
  onSave: (p: { amount: number; method: PayMethod; date: string; note: string }) => Promise<void>;
}) {
  const [amount, setAmount] = useState(suggested ? String(Math.round(suggested)) : '');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [date, setDate] = useState(isoDay(new Date()));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      const n = Number(amount.replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0 || n > 1000000) return setError(tx('studio.coach.Account.40'));
      setBusy(true);
      setError('');
      try {
        await onSave({ amount: Math.round(n * 100) / 100, method, date, note: note.trim() });
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <b>{tx('studio.coach.Account.41')}{' '}{firstName}</b>
      <label>{tx('studio.coach.Account.42')}<input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontFamily: 'var(--st-fig)', fontSize: 24, fontWeight: 700 }} /></label>
      <div role="radiogroup" aria-label={tx('studio.coach.Account.43')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {payMethods.map(([id, label]) => (
          <button key={id} type="button" role="radio" aria-checked={method === id} className={method === id ? 'st-toggle on' : 'st-toggle'} onClick={() => setMethod(id)}>{label}</button>
        ))}
      </div>
      <div className="st-grid2">
        <label>{tx('studio.coach.Account.44')}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>{tx('studio.coach.Account.35')}<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Account.37') : tx('studio.coach.Account.45')}</button>
        <button type="button" className="st-btn plain" onClick={onCancel}>{tx('studio.coach.Account.39')}</button>
      </div>
    </form>
  );
}
