import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import {
  ago, cardLabel, familyAccount, familyPayOptions, familyPrices, friendly, money, perSession, reportPayment, withdrawPayment,
  type FamilyAccount, type FamilyPrices, type PayOptions, type ReportMethod,
} from '../data';
import { intlLocale } from '../../i18n/format';

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale());
const methodName: Record<ReportMethod, string> = { bit: 'ביט', paybox: 'PayBox', cash: 'מזומן' };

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
      <b style={{ fontSize: 16 }}>כרטיסייה ותשלומים</b>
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
                      ? <>נשארו <b className="st-num" style={{ color: 'var(--st-ink)' }}>{a.sessions_left}</b>{a.card_total && a.cards_open === 1 ? ` מתוך ${a.card_total}` : ''} אימונים{a.next_expiry ? ` · עד ${dayLabel(a.next_expiry)}` : ''}</>
                      : 'אין כרטיסייה פעילה'}
                  </span>
                )}
              </span>
              {a && (a.balance >= 0.5 ? <span className="st-tag red">לתשלום <bdi dir="ltr">{money(a.balance)}</bdi></span>
                : a.balance <= -0.5 ? <span className="st-tag sky">זכות <bdi dir="ltr">{money(-a.balance)}</bdi></span>
                : <span className="st-tag sky">הכל שולם</span>)}
            </div>
            {pr && <PriceLines prices={pr} />}
            {p && <PayCoach playerId={playerId} opts={p} due={a && a.balance >= 0.5 ? a.balance : null} onChange={load} />}
          </div>
        );
      })}
      <small className="st-mut">לפי מה שהמאמן רשם. התשלום עצמו נעשה ישירות מול המאמן, ו-iPlays לא רואה ולא גובה כסף.</small>
    </section>
  );
}

/** The coach's price list: one session and the punch cards he offers. */
function PriceLines({ prices }: { prices: FamilyPrices }) {
  return (
    <div style={{ display: 'grid', gap: 4 }} aria-label={`המחירון של ${prices.business_name}`}>
      <span className="st-mut" style={{ fontWeight: 700 }}>מחירון</span>
      {prices.single != null && <span className="st-mut">אימון בודד · <bdi dir="ltr">{money(prices.single)}</bdi></span>}
      {prices.cards.map((c) => (
        <span key={c.id} className="st-mut">כרטיסייה: {cardLabel(c)} · {perSession(c)} לאימון</span>
      ))}
      {prices.cards.length > 0 && <small className="st-mut">רוצים כרטיסייה? כתבו למאמן, והוא יפתח אותה עבורכם.</small>}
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
          <span className="grow st-mut">דיווחתם על <bdi dir="ltr">{money(Number(r.amount))}</bdi> ב{methodName[r.method]} · {ago(r.reported_at)}</span>
          <span className="st-tag amber">מחכה לאישור המאמן</span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }}
            onClick={async () => { await withdrawPayment(r.id).catch(() => undefined); onChange(); }}>ביטול הדיווח</button>
        </div>
      ))}
      {sent && !open && <span className="st-tag sky" style={{ justifySelf: 'start' }}><Icon name="check" size={14} /> נשלח למאמן. כשהוא יאשר תקבלו הודעה.</span>}
      {!open ? (
        methods.length > 0 && (
          <button type="button" className="st-btn line" onClick={() => { setOpen(true); setSent(false); if (methods.length === 1) setMethod(methods[0]); }}>
            <Icon name="wallet" size={16} /> תשלום למאמן
          </button>
        )
      ) : (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          if (!method) return setError('בחרו איך שילמתם');
          if (!amountOk) return setError('סכום לא תקין');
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
          <label>סכום (₪)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontFamily: 'var(--st-fig)', fontSize: 22, fontWeight: 700 }} /></label>
          <div role="radiogroup" aria-label="איך משלמים" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {methods.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} className={method === m ? 'st-toggle on' : 'st-toggle'}
                onClick={() => { setMethod(m); setCopied(false); }}>{methodName[m]}</button>
            ))}
          </div>
          {method === 'bit' && opts.bit_phone && (
            <div className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="grow">שלחו בביט למספר <b dir="ltr" className="st-num" style={{ whiteSpace: 'nowrap' }}>{opts.bit_phone}</b></span>
              <button type="button" className="st-btn plain" style={{ minHeight: 34 }}
                onClick={() => navigator.clipboard?.writeText(opts.bit_phone!.replace(/[^0-9+]/g, '')).then(() => setCopied(true)).catch(() => undefined)}>
                {copied ? 'הועתק' : 'העתקת המספר'}
              </button>
            </div>
          )}
          {method === 'paybox' && opts.paybox_url && (
            <a className="st-btn line" href={opts.paybox_url} target="_blank" rel="noopener noreferrer">פתיחת PayBox של המאמן</a>
          )}
          {method === 'cash' && <span className="st-mut">תנו את הכסף למאמן ביד, ואז דווחו כאן.</span>}
          {method && (
            <>
              <label>הערה למאמן (לא חובה)<input maxLength={200} placeholder="למשל: על חודש נובמבר" value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <span className="st-mut">אחרי ששילמתם לחצו "שילמתי". המאמן יקבל התראה ויאשר כשיראה שהכסף הגיע.</span>
            </>
          )}
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy || !method}>{busy ? 'שולח…' : 'שילמתי'}</button>
            <button type="button" className="st-btn plain" onClick={close}>ביטול</button>
          </div>
        </form>
      )}
    </div>
  );
}
