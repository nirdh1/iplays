import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import { CoachDashboard } from './Dashboard';
import {
  accounts, businessCards, addDays, addLedger, ago, decidePayment, payMethodLabel, payMethods, payReports, deleteLedger, friendly, updateLedger, isoDay, ledgerBetween, ledgerCategories, money, roster,
  type Account, type BusinessCard, type Business, type LedgerCategory, type LedgerEntry, type LedgerKind, type PayMethod, type PayReport, type Trainee,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

type PayTab = 'overview' | 'debts' | 'cards' | 'history' | 'report';
const payTabs: [PayTab, string][] = [['overview', tx('studio.coach.Money.0')], ['debts', tx('studio.coach.Money.1')], ['cards', tx('studio.coach.Money.2')], ['history', tx('studio.coach.Money.3')], ['report', tx('studio.coach.Money.4')]];

/** Payments: the coach's own books, debts and punch cards. Nothing is charged through iPlays. */
export function CoachMoney({ business, openNew, focus = '' }: { business: Business; openNew: boolean; focus?: string }) {
  const [tab, setTab] = useState<PayTab>((payTabs.find(([k]) => k === focus)?.[0]) ?? 'overview');
  const [list, setList] = useState<LedgerEntry[] | null>(null);
  const [players, setPlayers] = useState<Trainee[]>([]);
  const [adding, setAdding] = useState(openNew);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  const [accs, setAccs] = useState<Account[] | null>(null);
  useEffect(() => {
    accounts(business.id).then(setAccs).catch(() => setAccs([]));
    ledgerBetween(business.id, addDays(new Date(), -365), addDays(new Date(), 1)).then(setList).catch(() => setError(tx('studio.coach.Money.5')));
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

  const tabBar = (
    <div className="st-chips" role="tablist" aria-label={tx('studio.coach.Money.6')} style={{ marginBottom: 12 }}>
      {payTabs.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'st-chip on' : 'st-chip'}
          onClick={() => { setTab(k); window.history.replaceState(null, '', `#studio/coach/payments${k === 'overview' ? '' : '/' + k}`); }}>{l}</button>
      ))}
    </div>
  );
  if (tab === 'report') return <div>{tabBar}<CoachDashboard business={business} /></div>;
  if (tab === 'debts') return <div>{tabBar}<Reports business={business} onDecided={() => setRev((r) => r + 1)} /><Owes accs={accs} name={name} /></div>;
  if (tab === 'cards') return <div>{tabBar}<Cards business={business} name={name} /></div>;
  if (tab === 'history') return <div>{tabBar}<History list={list} error={error} label={label} name={name} players={players} business={business} onChanged={() => setRev((r) => r + 1)} /></div>;
  return (
    <div>
    {tabBar}
    <div className="st-cols">
      <div>
        <div className="st-kpis">
          <div className="st-kpi"><small>{tx('studio.coach.Money.7')}</small><b style={{ color: 'var(--st-sky)' }}>{money(inc)}</b></div>
          <div className="st-kpi"><small>{tx('studio.coach.Money.8')}</small><b style={{ color: '#ff8f9a' }}>{money(exp)}</b></div>
          <div className="st-kpi"><small>{tx('studio.coach.Money.9')}</small><b>{money(inc - exp)}</b></div>
        </div>
        {adding ? (
          <NewEntry business={business} players={players} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setRev((r) => r + 1); }} />
        ) : (
          <button type="button" className="st-btn big" onClick={() => setAdding(true)}><Icon name="plus" size={20} />{' '}{tx('studio.coach.Money.10')}</button>
        )}
        <ErrorLine text={error} />
        <Reports business={business} onDecided={() => setRev((r) => r + 1)} />
        <Owes accs={accs} name={name} />
        <section className="st-card">
          <h2>{tx('studio.coach.Money.11')}</h2>
          {!list ? <Loading /> : list.length === 0 ? <Empty>{tx('studio.coach.Money.12')}</Empty> : list.slice(0, 60).map((e) => (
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
          <span className="st-mut">{tx('studio.coach.Money.13')}</span>
        </section>
      </div>
    </div>
    </div>
  );
}

/** Full history with filters: trainee, kind, period, method. */
function History({ list, error, label, name, players, business, onChanged }: {
  list: LedgerEntry[] | null; error: string; label: (c: LedgerCategory) => string; name: (id: string | null) => string;
  players: Trainee[]; business: Business; onChanged: () => void;
}) {
  const [who, setWho] = useState('');
  const [kind, setKind] = useState<'' | LedgerKind>('');
  const [days, setDays] = useState(90);
  const [method, setMethod] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const from = addDays(new Date(), -days).getTime();
  const rows = (list ?? []).filter((e) => (!who || e.player_id === who) && (!kind || e.kind === kind) && (!method || e.method === method)
    && new Date(`${e.occurred_on}T12:00:00`).getTime() >= from);
  const inc = rows.filter((e) => e.kind === 'income').reduce((n, e) => n + e.amount, 0);
  const exp = rows.filter((e) => e.kind === 'expense').reduce((n, e) => n + e.amount, 0);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.Money.14')}</h2>
      <div className="st-form st-grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
        <label>{tx('studio.coach.Money.15')}<select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">{tx('studio.coach.Money.16')}</option>
          {players.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
        </select></label>
        <label>{tx('studio.coach.Money.17')}<select value={kind} onChange={(e) => setKind(e.target.value as '' | LedgerKind)}>
          <option value="">{tx('studio.coach.Money.18')}</option><option value="income">{tx('studio.coach.Money.19')}</option><option value="expense">{tx('studio.coach.Money.20')}</option>
        </select></label>
        <label>{tx('studio.coach.Money.21')}<select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={30}>{tx('studio.coach.Money.22')}</option><option value={90}>{tx('studio.coach.Money.23')}</option><option value={365}>{tx('studio.coach.Money.24')}</option>
        </select></label>
        <label>{tx('studio.coach.Money.25')}<select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">{tx('studio.coach.Money.18')}</option>
          {payMethods.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
        </select></label>
      </div>
      <span className="st-mut">{tx('studio.coach.Money.19')}{' '}<b className="st-num" style={{ color: 'var(--st-sky)' }}><bdi dir="ltr">{money(inc)}</bdi></b>{' '}{tx('studio.coach.Money.26')}{' '}<b className="st-num" style={{ color: '#ff8f9a' }}><bdi dir="ltr">{money(exp)}</bdi></b> · {rows.length}{' '}{tx('studio.coach.Money.27')}</span>
      <ErrorLine text={error} />
      {!list ? <Loading /> : rows.length === 0 ? <Empty>{tx('studio.coach.Money.28')}</Empty> : rows.map((e) => (
        editing === e.id ? (
          <NewEntry key={e.id} business={business} players={players} initial={e} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
        ) : (
          <Row key={e.id} e={e} title={label(e.category)} who={name(e.player_id)} onEdit={() => setEditing(e.id)} onDeleted={onChanged} />
        )
      ))}
    </section>
  );
}

/** Punch cards across all trainees: active, ending soon, finished. Selling a card happens on the trainee's card. */
function Cards({ business, name }: { business: Business; name: (id: string | null) => string }) {
  const [cards, setCards] = useState<BusinessCard[] | null | undefined>(undefined);
  const [f, setF] = useState<'active' | 'ending' | 'done'>('active');
  useEffect(() => { businessCards(business.id).then(setCards); }, [business.id]);
  if (cards === undefined) return <section className="st-card"><Loading /></section>;
  if (cards === null) return <section className="st-card"><span className="st-mut">{tx('studio.coach.Money.29')}</span></section>;
  const soon = Date.now() + 14 * 864e5;
  const finished = (c: BusinessCard) => c.closed || c.used >= c.sessions_total || (!!c.expires_on && new Date(`${c.expires_on}T23:59:59`).getTime() < Date.now());
  const ending = (c: BusinessCard) => !finished(c) && (c.sessions_total - c.used <= 1 || (!!c.expires_on && new Date(`${c.expires_on}T23:59:59`).getTime() < soon));
  const groups = { active: cards.filter((c) => !finished(c) && !ending(c)), ending: cards.filter(ending), done: cards.filter(finished) };
  const shown = groups[f];
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.Money.2')}</h2>
      <div className="st-chips" role="group" aria-label={tx('studio.coach.Money.30')}>
        {([['active', tx('studio.coach.Money.31')], ['ending', tx('studio.coach.Money.32')], ['done', tx('studio.coach.Money.33')]] as const).map(([k, l]) => (
          <button key={k} type="button" className={f === k ? 'st-chip on' : 'st-chip'} aria-pressed={f === k} onClick={() => setF(k)}>{l} {groups[k].length}</button>
        ))}
      </div>
      <span className="st-mut">{tx('studio.coach.Money.34')}</span>
      {shown.length === 0 ? <Empty>{tx('studio.coach.Money.35')}</Empty> : shown.map((c) => {
        const left = Math.max(0, c.sessions_total - c.used);
        return (
          <a key={c.id} className="st-row" href={`#studio/coach/trainees/${c.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className="grow" style={{ display: 'grid' }}>
              <b>{name(c.player_id) || tx('studio.coach.Money.15')}</b>
              <span className="st-mut">{c.sessions_total}{' '}{tx('studio.coach.Money.36')}{' '}<bdi dir="ltr">{money(c.price)}</bdi>{' '}{tx('studio.coach.Money.37')}{new Date(`${c.started_on}T12:00:00`).toLocaleDateString(intlLocale())}{c.expires_on ? tx('studio.coach.Money.38', { v0: new Date(`${c.expires_on}T12:00:00`).toLocaleDateString(intlLocale()) }) : ''}</span>
            </span>
            <span className={f === 'ending' ? 'st-tag amber' : f === 'done' ? 'st-tag muted' : 'st-tag sky'}>{c.closed ? tx('studio.coach.Money.39') : tx('studio.coach.Money.40', { v0: left })}</span>
          </a>
        );
      })}
    </section>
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
        <span className="st-mut">{new Date(`${e.occurred_on}T12:00:00`).toLocaleDateString(intlLocale())}{e.method ? ` · ${payMethodLabel(e.method)}` : ''}{e.note ? ` · ${e.note}` : ''}</span>
      </span>
      <b className="st-num" style={{ fontSize: 20, color: inc ? 'var(--st-sky)' : '#ff8f9a' }}><bdi dir="ltr">{inc ? '+' : '−'}{money(e.amount)}</bdi></b>
      <button type="button" aria-label={tx('studio.coach.Money.41')} onClick={onEdit} style={{ background: 'none', border: 0, color: 'var(--st-mut)', cursor: 'pointer', padding: 6 }}><Icon name="edit" size={16} /></button>
      {ask ? (
        <button type="button" className="st-btn line" style={{ minHeight: 36, padding: '0 10px' }} disabled={busy}
          onClick={async () => { setBusy(true); try { await deleteLedger(e.id); onDeleted(); } finally { setBusy(false); } }}>{tx('studio.coach.Money.42')}</button>
      ) : (
        <button type="button" aria-label={tx('studio.coach.Money.43')} onClick={() => setAsk(true)} style={{ background: 'none', border: 0, color: 'var(--st-mut)', cursor: 'pointer', padding: 6 }}><Icon name="close" size={16} /></button>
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
          setError(tx('studio.coach.Money.44'));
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
        {initial && <b>{tx('studio.coach.Money.41')}</b>}
        <div className="st-seg">
          <button type="button" className={kind === 'income' ? 'yes' : ''} onClick={() => pick('income')}>{tx('studio.coach.Money.45')}</button>
          <button type="button" className={kind === 'expense' ? 'no' : ''} onClick={() => pick('expense')}>{tx('studio.coach.Money.46')}</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ledgerCategories.filter((c) => c.kind === kind).map((c) => (
            <button key={c.id} type="button" className={cat === c.id ? 'st-toggle on' : 'st-toggle'} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</button>
          ))}
        </div>
        <div className="st-grid2">
          <label>{tx('studio.coach.Money.47')}<input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} style={{ fontFamily: 'var(--st-fig)', fontSize: 24, fontWeight: 700 }} /></label>
          <label>{tx('studio.coach.Money.48')}<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        {kind === 'income' && players.length > 0 && (
          <label>{tx('studio.coach.Money.49')}<select value={player} onChange={(e) => setPlayer(e.target.value)}>
            <option value="">—</option>
            {players.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
          </select></label>
        )}
        {kind === 'income' && (
          <div role="radiogroup" aria-label={tx('studio.coach.Money.50')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {payMethods.map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={method === id} className={method === id ? 'st-toggle on' : 'st-toggle'} onClick={() => setMethod(method === id ? null : id)}>{label}</button>
            ))}
          </div>
        )}
        <label>{tx('studio.coach.Money.51')}<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <ErrorLine text={error} />
        <div className="st-actions">
          <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Money.52') : tx('studio.coach.Money.53')}</button>
          <button type="button" className="st-btn plain" onClick={onClose}>{tx('studio.coach.Money.54')}</button>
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
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.Money.55')}</h2>
        {owe.length > 0 && <span className="st-mut">{tx('studio.coach.Money.56')}{' '}<b className="st-num" style={{ color: '#ff8f9a', fontSize: 18 }}><bdi dir="ltr">{money(total)}</bdi></b></span>}
      </div>
      {owe.length === 0 ? <span className="st-mut">{tx('studio.coach.Money.57')}</span> : owe.map((a) => (
        <a key={a.player_id} className="st-row" href={`#studio/coach/trainees/${a.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="grow"><b>{name(a.player_id) || tx('studio.coach.Money.15')}</b>{a.uncovered > 0 && <><br /><span className="st-mut">{a.uncovered === 1 ? tx('studio.coach.Money.58') : tx('studio.coach.Money.59', { v0: a.uncovered })}{' '}{tx('studio.coach.Money.60')}</span></>}</span>
          <span className="st-tag red">{tx('studio.coach.Money.61')}{' '}<bdi dir="ltr">{money(a.balance)}</bdi></span>
        </a>
      ))}
      {low.length > 0 && (
        <>
          <b style={{ marginTop: 6 }}>{tx('studio.coach.Money.62')}</b>
          {low.map((a) => (
            <a key={a.player_id} className="st-row" href={`#studio/coach/trainees/${a.player_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <span className="grow">{name(a.player_id) || tx('studio.coach.Money.15')}</span>
              <span className="st-tag amber">{a.sessions_left === 0 ? tx('studio.coach.Money.63') : tx('studio.coach.Money.64')}</span>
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
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.Money.65')}</h2>
        {pending.length > 0 && <span className="st-tag amber">{pending.length === 1 ? tx('studio.coach.Money.66') : tx('studio.coach.Money.67', { v0: pending.length })}</span>}
      </div>
      {pending.length === 0 ? <span className="st-mut">{tx('studio.coach.Money.68')}</span> : (
        <span className="st-mut">{tx('studio.coach.Money.69')}</span>
      )}
      {pending.map((r) => <PendingReport key={r.id} r={r} onDone={() => { setRev((x) => x + 1); onDecided(); }} />)}
      {done.length > 0 && <b style={{ marginTop: 6 }}>{tx('studio.coach.Money.70')}</b>}
      {done.map((r) => (
        <div key={r.id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>{r.first_name} {r.last_name} · <bdi dir="ltr">{money(r.amount)}</bdi></b>
            <span className="st-mut">{payMethodLabel(r.method)} · {ago(r.decided_at ?? r.reported_at)}</span>
          </span>
          <span className={r.status === 'confirmed' ? 'st-tag sky' : 'st-tag'}>{r.status === 'confirmed' ? tx('studio.coach.Money.71') : tx('studio.coach.Money.72')}</span>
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
    if (ok && (!Number.isFinite(n) || n <= 0 || n > 10000)) return setError(tx('studio.coach.Money.44'));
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
        <b>{r.first_name} {r.last_name} · <bdi dir="ltr">{money(r.amount)}</bdi>{' '}{tx('studio.coach.Money.73')}{payMethodLabel(r.method)}</b>
        <span className="st-mut">{r.reporter ? tx('studio.coach.Money.74', { v0: r.reporter }) : ''}{ago(r.reported_at)}{r.note ? ` · ${r.note}` : ''}</span>
      </span>
      {fix && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{tx('studio.coach.Money.75')}
          <input inputMode="decimal" aria-label={tx('studio.coach.Money.76')} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 90 }} />
        </label>
      )}
      <div className="st-actions" style={{ margin: 0 }}>
        <button type="button" className="st-btn" style={{ minHeight: 36 }} disabled={busy} onClick={() => decide(true)}>
          <Icon name="check" size={16} /> {fix ? tx('studio.coach.Money.77') : tx('studio.coach.Money.78')}
        </button>
        {!fix && <button type="button" className="st-btn plain" style={{ minHeight: 36 }} disabled={busy} onClick={() => setFix(true)}>{tx('studio.coach.Money.79')}</button>}
        <button type="button" className="st-btn line" style={{ minHeight: 36 }} disabled={busy} onClick={() => decide(false)}>{tx('studio.coach.Money.80')}</button>
      </div>
      <ErrorLine text={error} />
    </div>
  );
}
