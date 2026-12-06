import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import {
  accounts, addDays, addLedger, ago, decidePayment, payMethodLabel, payMethods, payReports, deleteLedger, friendly, updateLedger, isoDay, ledgerBetween, ledgerCategories, money, roster,
  type Account, type Business, type LedgerCategory, type LedgerEntry, type LedgerKind, type PayMethod, type PayReport, type Trainee,
} from '../data';

/** The coach's own books: income and expenses they record. Nothing is charged through iPlays. */
export function CoachMoney({ business, openNew }: { business: Business; openNew: boolean }) {
  const [list, setList] = useState<LedgerEntry[] | null>(null);
  const [players, setPlayers] = useState<Trainee[]>([]);
  const [adding, setAdding] = useState(openNew);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  const [accs, setAccs] = useState<Account[] | null>(null);
  useEffect(() => {
    accounts(business.id).then(setAccs).catch(() => setAccs([]));
    ledgerBetween(business.id, addDays(new Date(), -365), addDays(new Date(), 1)).then(setList).catch(() => setError('טעינת הרישומים נכשלה'));
    roster(business.id).then(setPlayers).catch(() => undefined);
  }, [business.id, rev]);
  const name = (id: string | null) => {
    const p = players.find((x) => x.player_id === id);
    return p ? `${p.first_name} ${p.last_name}` : '';
  };
  const label = (c: LedgerCategory) => ledgerCategories.find((x) => x.id === c)?.label ?? c;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const thisMonth = (list ?? []).filter((e) => new Date(`${e.occurred_on}T12:00:00`) >= monthStart);
  const inc = thisMonth.filter((e) => e.kind === 'income').reduce((n, e) => n + e.amount, 0);
  const exp = thisMonth.filter((e) => e.kind === 'expense').reduce((n, e) => n + e.amount, 0);

  return (
    <div className="st-cols">
      <div>
        <div className="st-kpis">
          <div className="st-kpi"><small>הכנסות החודש</small><b style={{ color: 'var(--st-sky)' }}>{money(inc)}</b></div>
          <div className="st-kpi"><small>הוצאות החודש</small><b style={{ color: '#ff8f9a' }}>{money(exp)}</b></div>
          <div className="st-kpi"><small>נטו</small><b>{money(inc - exp)}</b></div>
        </div>
        {adding ? (
          <NewEntry business={business} players={players} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setRev((r) => r + 1); }} />
        ) : (
          <button type="button" className="st-btn big" onClick={() => setAdding(true)}><Icon name="plus" size={20} /> רישום הכנסה או הוצאה</button>
        )}
        <ErrorLine text={error} />
        <Reports business={business} onDecided={() => setRev((r) => r + 1)} />
        <Owes accs={accs} name={name} />
        <section className="st-card">
          <h2>רישומים אחרונים</h2>
          {!list ? <Loading /> : list.length === 0 ? <Empty>עוד אין רישומים. רשום תשלום שקיבלת או הוצאה על מגרש, ציוד או מאמן.</Empty> : list.slice(0, 60).map((e) => (
            editing === e.id ? (
              <NewEntry key={e.id} business={business} players={players} initial={e} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setRev((r) => r + 1); }} />
            ) : (
              <Row key={e.id} e={e} title={label(e.category)} who={name(e.player_id)} onEdit={() => setEditing(e.id)} onDeleted={() => setRev((r) => r + 1)} />
            )
          ))}
        </section>
      </div>
      <div>
        <section className="st-card" style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 16 }}>{business.name}</b>
          <span className="st-mut">הרישומים גלויים רק לך. ההורים לא רואים אותם, ושום דבר לא נגבה דרך iPlays.</span>
        </section>
      </div>
    </div>
  );
}

function Row({ e, title, who, onEdit, onDeleted }: { e: LedgerEntry; title: string; who: string; onEdit: () => void; onDeleted: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const inc = e.kind === 'income';
  return (
    <div className="st-row">
      <span style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', flex: 'none', background: inc ? 'var(--st-sky-soft)' : 'var(--st-red-soft)', color: inc ? 'var(--st-sky)' : '#ff8f9a' }}>
        <Icon name={inc ? 'plus' : 'wallet'} size={18} />
      </span>
      <span className="grow" style={{ display: 'grid' }}>
        <b>{title}{who ? ` · ${who}` : ''}</b>
        <span className="st-mut">{new Date(`${e.occurred_on}T12:00:00`).toLocaleDateString('he-IL')}{e.method ? ` · ${payMethodLabel(e.method)}` : ''}{e.note ? ` · ${e.note}` : ''}</span>
      </span>
      <b className="st-num" style={{ fontSize: 20, color: inc ? 'var(--st-sky)' : '#ff8f9a' }}><bdi dir="ltr">{inc ? '+' : '−'}{money(e.amount)}</bdi></b>
      <button type="button" aria-label="תיקון רישום" onClick={onEdit} style={{ background: 'none', border: 0, color: 'var(--st-mut)', cursor: 'pointer', padding: 6 }}><Icon name="edit" size={16} /></button>
      {ask ? (
        <button type="button" className="st-btn line" style={{ minHeight: 36, padding: '0 10px' }} disabled={busy}
          onClick={async () => { setBusy(true); try { await deleteLedger(e.id); onDeleted(); } finally { setBusy(false); } }}>מחק</button>
      ) : (
        <button type="button" aria-label="מחיקת רישום" onClick={() => setAsk(true)} style={{ background: 'none', border: 0, color: 'var(--st-mut)', cursor: 'pointer', padding: 6 }}><Icon name="close" size={16} /></button>
      )}
    </div>
  );
}

function NewEntry({ business, players, initial, onClose, onSaved }: { business: Business; players: Trainee[]; initial?: LedgerEntry; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<LedgerKind>(initial?.kind ?? 'income');
  const [cat, setCat] = useState<LedgerCategory>(initial?.category ?? 'lesson');
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '');
  const [date, setDate] = useState(initial?.occurred_on ?? isoDay(new Date()));
  const [player, setPlayer] = useState(initial?.player_id ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [method, setMethod] = useState<PayMethod | null>(initial ? initial.method ?? null : 'cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = (k: LedgerKind) => {
    setKind(k);
    setCat(k === 'income' ? 'lesson' : 'venue');
  };
  return (
    <section className="st-card">
      <form className="st-form" onSubmit={async (ev) => {
        ev.preventDefault();
        const n = Number(amount.replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0 || n > 1000000) {
          setError('סכום לא תקין');
          return;
        }
        setBusy(true);
        setError('');
        try {
          const row = { kind, category: cat, amount: Math.round(n * 100) / 100, occurred_on: date, note: note.trim(), player_id: kind === 'income' && player ? player : null, method: kind === 'income' ? method : null };
          if (initial) await updateLedger(initial.id, row);
          else await addLedger({ business_id: business.id, ...row });
          onSaved();
        } catch (e) {
          setError(friendly(e));
          setBusy(false);
        }
      }}>
        {initial && <b>תיקון רישום</b>}
        <div className="st-seg">
          <button type="button" className={kind === 'income' ? 'yes' : ''} onClick={() => pick('income')}>הכנסה</button>
          <button type="button" className={kind === 'expense' ? 'no' : ''} onClick={() => pick('expense')}>הוצאה</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ledgerCategories.filter((c) => c.kind === kind).map((c) => (
            <button key={c.id} type="button" className={cat === c.id ? 'st-toggle on' : 'st-toggle'} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</button>
          ))}
        </div>
        <div className="st-grid2">
          <label>סכום (₪)<input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontFamily: 'var(--st-fig)', fontSize: 24, fontWeight: 700 }} /></label>
          <label>תאריך<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        {kind === 'income' && players.length > 0 && (
          <label>ממי (לא חובה)<select value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">—</option>
            {players.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
          </select></label>
        )}
        {kind === 'income' && (
          <div role="radiogroup" aria-label="אמצעי תשלום" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {payMethods.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={method === id} className={method === id ? 'st-toggle on' : 'st-toggle'} onClick={() => setMethod(method === id ? null : id)}>{label}</button>
            ))}
          </div>
        )}
        <label>הערה (לא חובה)<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <ErrorLine text={error} />
        <div className="st-actions">
          <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="st-btn plain" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </section>
  );
}

/** Who owes, and whose card is about to run out. Tapping opens the trainee's card. */
function Owes({ accs, name }: { accs: Account[] | null; name: (id: string | null) => string }) {
  if (!accs) return <section className="st-card"><Loading /></section>;
  const owe = accs.filter((a) => a.balance >= 0.5).sort((a, b) => b.balance - a.balance);
  const low = accs.filter((a) => a.cards_open > 0 && a.sessions_left <= 1);
  const total = owe.reduce((n, a) => n + a.balance, 0);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>שחקנים בחובה</h2>
        {owe.length > 0 && <span className="st-mut">סה״כ טרם שולם <b className="st-num" style={{ color: '#ff8f9a', fontSize: 18 }}><bdi dir="ltr">{money(total)}</bdi></b></span>}
      </div>
      {owe.length === 0 ? <span className="st-mut">אין שחקנים בחובה כרגע.</span> : owe.map((a) => (
        <a key={a.player_id} className="st-row" href={`#studio/coach/players/${a.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="grow"><b>{name(a.player_id) || 'מתאמן'}</b>{a.uncovered > 0 && <><br /><span className="st-mut">{a.uncovered === 1 ? "אימון אחד" : `${a.uncovered} אימונים`} מחוץ לכרטיסייה</span></>}</span>
          <span className="st-tag red">טרם שולם <bdi dir="ltr">{money(a.balance)}</bdi></span>
        </a>
      ))}
      {low.length > 0 && (
        <>
          <b style={{ marginTop: 6 }}>כרטיסייה נגמרת</b>
          {low.map((a) => (
            <a key={a.player_id} className="st-row" href={`#studio/coach/players/${a.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="grow">{name(a.player_id) || 'מתאמן'}</span>
              <span className="st-tag amber">{a.sessions_left === 0 ? 'נגמרה' : 'נשאר אימון אחד'}</span>
            </a>
          ))}
        </>
      )}
    </section>
  );
}

/** Payments families reported ("I paid by Bit / PayBox / cash"). Nothing counts until the coach confirms. */
function Reports({ business, onDecided }: { business: Business; onDecided: () => void }) {
  const [list, setList] = useState<PayReport[] | null>(null);
  const [rev, setRev] = useState(0);
  useEffect(() => { payReports(business.id).then(setList).catch(() => setList([])); }, [business.id, rev]);
  if (!list || list.length === 0) return null;
  const pending = list.filter((r) => r.status === 'pending');
  const done = list.filter((r) => r.status !== 'pending').slice(0, 5);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>דיווחי תשלום</h2>
        {pending.length > 0 && <span className="st-tag amber">{pending.length === 1 ? 'אחד מחכה לך' : `${pending.length} מחכים לך`}</span>}
      </div>
      {pending.length === 0 ? <span className="st-mut">אין דיווחים שמחכים לאישור.</span> : (
        <span className="st-mut">בדוק שהכסף הגיע (בביט, ב-PayBox או ביד) ואשר. רק אישור רושם את התשלום ומעדכן את היתרה.</span>
      )}
      {pending.map((r) => <PendingReport key={r.id} r={r} onDone={() => { setRev((x) => x + 1); onDecided(); }} />)}
      {done.length > 0 && <b style={{ marginTop: 6 }}>טופלו לאחרונה</b>}
      {done.map((r) => (
        <div key={r.id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{r.first_name} {r.last_name} · <bdi dir="ltr">{money(r.amount)}</bdi></b>
            <span className="st-mut">{payMethodLabel(r.method)} · {ago(r.decided_at ?? r.reported_at)}</span>
          </span>
          <span className={r.status === 'confirmed' ? 'st-tag sky' : 'st-tag'}>{r.status === 'confirmed' ? 'אושר' : 'לא אושר'}</span>
        </div>
      ))}
    </section>
  );
}

function PendingReport({ r, onDone }: { r: PayReport; onDone: () => void }) {
  const [amount, setAmount] = useState(String(r.amount));
  const [fix, setFix] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (ok: boolean) => {
    const n = Number(amount.replace(',', '.'));
    if (ok && (!Number.isFinite(n) || n <= 0 || n > 10000)) return setError('סכום לא תקין');
    setBusy(true);
    setError('');
    try {
      await decidePayment(r.id, ok, ok ? Math.round(n * 100) / 100 : undefined);
      onDone();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };
  return (
    <div className="st-row" style={{ flexWrap: 'wrap' }}>
      <span className="grow" style={{ display: 'grid', minWidth: 160 }}>
        <b>{r.first_name} {r.last_name} · <bdi dir="ltr">{money(r.amount)}</bdi> ב{payMethodLabel(r.method)}</b>
        <span className="st-mut">{r.reporter ? `דיווח: ${r.reporter} · ` : ''}{ago(r.reported_at)}{r.note ? ` · ${r.note}` : ''}</span>
      </span>
      {fix && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>התקבל בפועל ₪
          <input inputMode="decimal" aria-label="הסכום שהתקבל" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 90 }} />
        </label>
      )}
      <div className="st-actions" style={{ margin: 0 }}>
        <button type="button" className="st-btn" style={{ minHeight: 36 }} disabled={busy} onClick={() => decide(true)}>
          <Icon name="check" size={16} /> {fix ? 'אישור הסכום' : 'אישור'}
        </button>
        {!fix && <button type="button" className="st-btn plain" style={{ minHeight: 36 }} disabled={busy} onClick={() => setFix(true)}>סכום אחר</button>}
        <button type="button" className="st-btn line" style={{ minHeight: 36 }} disabled={busy} onClick={() => decide(false)}>לא קיבלתי</button>
      </div>
      <ErrorLine text={error} />
    </div>
  );
}
