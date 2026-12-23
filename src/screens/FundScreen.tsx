/**
 * Real team fund (backend mode): collections, "I paid" for my children,
 * treasurer review of every family, expenses and treasurers.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, SectionHeader, Tag } from '../components/ui';
import { BottomSheet } from '../components/shell';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError, getMembers, getRoster, roleLabel, type Member, type Player } from '../lib/api';
import {
  addExpense,
  appointTreasurer,
  collectionPresets,
  collectionTarget,
  createCollection,
  deleteExpense,
  fundError,
  loadFund,
  methodLabel,
  removeTreasurer,
  reportPayment,
  setCollectionStatus,
  setPaymentStatus,
  shekel,
  statusLabel,
  type Collection,
  type FundData,
  type PayMethod,
  type Payment,
} from '../lib/fundApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => fundError(e) ?? friendlyError(e);
const dateLabel = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);
const isUrl = (s: string) => /^https?:\/\//i.test(s.trim());

export function FundScreen({ teamId, onBack }: { teamId: string; onBack: () => void }) {
  const { session, teams } = useAuth();
  const me = session!.user.id;
  const team = teams.find((t) => t.id === teamId);
  const [data, setData] = useState<FundData | null>(null);
  const [roster, setRoster] = useState<Player[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'collection' | 'expense' | 'treasurers'>(null);
  const [paying, setPaying] = useState<{ c: Collection; p: Player } | null>(null);
  const [review, setReview] = useState<Collection | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, r, m] = await Promise.all([loadFund(teamId), getRoster(teamId), getMembers(teamId)]);
      setData(d);
      setRoster(r);
      setMembers(m);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = (p: Promise<unknown>) => p.then(load).catch((e) => setError(errText(e)));

  if (!team) {
    return (
      <div className="ip-stack">
        <BackBar onBack={onBack} title={tx('screens.FundScreen.0')} />
        <EmptyState icon="team" title={tx('screens.FundScreen.1')} text={tx('screens.FundScreen.2')} />
      </div>
    );
  }

  const myKids = roster.filter((p) => p.guardians.includes(me));
  const open = data?.collections.filter((c) => c.status === 'open') ?? [];
  const past = data?.collections.filter((c) => c.status !== 'open') ?? [];
  const raised = data ? [...data.summary.values()].reduce((s, x) => s + x.raised, 0) : 0;
  const spent = data?.expenses.reduce((s, e) => s + e.amount, 0) ?? 0;
  const payOf = (c: Collection, p: Player) => data?.payments.find((x) => x.collection_id === c.id && x.player_id === p.id);
  const owed = open.reduce((s, c) => s + myKids.filter((k) => !['confirmed', 'exempt', 'reported'].includes(payOf(c, k)?.status ?? '')).length * c.amount_per_child, 0);
  const nameOf = (id: string) => members.find((m) => m.user_id === id)?.full_name ?? tx('screens.FundScreen.3');

  return (
    <div className="ip-stack">
      <BackBar onBack={onBack} title={tx('screens.FundScreen.0')} />
      <p className="ip-muted">{team.name}</p>
      {error && <p className="ip-error" role="alert">{error}</p>}

      {data && (
        <>
          <div className="ip-stats ip-stats--compact">
            <div className="ip-stat">
              <span className="ip-stat-value">{shekel(raised)}</span>
              <span className="ip-stat-label">{tx('screens.FundScreen.4')}</span>
            </div>
            <div className="ip-stat">
              <span className="ip-stat-value">{shekel(raised - spent)}</span>
              <span className="ip-stat-label">{tx('screens.FundScreen.5')}</span>
            </div>
            {myKids.length > 0 && (
              <div className={`ip-stat ${owed ? 'ip-stat--accent' : ''}`}>
                <span className="ip-stat-value">{owed ? shekel(owed) : '✓'}</span>
                <span className="ip-stat-label">{owed ? tx('screens.FundScreen.6') : tx('screens.FundScreen.7')}</span>
              </div>
            )}
          </div>

          {myKids.length > 0 && (
            <div className="ip-btn-row">
              {myKids.map((k) => (
                <Button key={k.id} variant="ghost" size="sm" icon="wallet" onClick={() => (window.location.hash = `costs/${k.id}`)}>
                  {tx('screens.FundScreen.8')}{' '}{k.first_name}
                </Button>
              ))}
            </div>
          )}

          {!data.hasManager && (
            <Card>
              <strong>{tx('screens.FundScreen.9')}</strong>
              <p className="ip-muted">{tx('screens.FundScreen.10')}</p>
              <div className="ip-btn-row">
                <Button variant="primary" icon="wallet" onClick={() => run(appointTreasurer(teamId))}>
                  {tx('screens.FundScreen.11')}
                </Button>
              </div>
            </Card>
          )}

          {data.canManage && (
            <div className="ip-btn-row">
              <Button variant="primary" icon="plus" onClick={() => setSheet('collection')}>
                {tx('screens.FundScreen.12')}
              </Button>
              <Button variant="secondary" icon="wallet" onClick={() => setSheet('expense')}>
                {tx('screens.FundScreen.13')}
              </Button>
              <Button variant="ghost" icon="team" onClick={() => setSheet('treasurers')}>
                {tx('screens.FundScreen.14')}
              </Button>
            </div>
          )}

          <section>
            <SectionHeader title={tx('screens.FundScreen.15')} icon="wallet" />
            {open.length === 0 ? (
              <EmptyState icon="wallet" title={tx('screens.FundScreen.16')} text={data.canManage ? tx('screens.FundScreen.17') : tx('screens.FundScreen.18')} />
            ) : (
              <div className="ip-stack ip-stack--tight">
                {open.map((c) => (
                  <CollectionCard
                    key={c.id}
                    c={c}
                    data={data}
                    kids={myKids}
                    payOf={payOf}
                    onPay={(p) => setPaying({ c, p })}
                    onReview={data.canManage ? () => setReview(c) : undefined}
                  />
                ))}
              </div>
            )}
          </section>

          {data.expenses.length > 0 && (
            <section>
              <SectionHeader title={tx('screens.FundScreen.19')} icon="wallet" />
              <Card padded={false}>
                {data.expenses.map((e) => (
                  <div key={e.id} className="ip-member">
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">{e.title}</span>
                      <span className="ip-list-row-sub">
                        {[dateLabel(e.spent_on), e.collection_id && data.collections.find((c) => c.id === e.collection_id)?.title].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <strong>{shekel(e.amount)}</strong>
                    {data.canManage && (
                      <button type="button" className="ip-icon-btn ip-icon-btn--plain" aria-label={tx('screens.FundScreen.20', { v0: e.title })} onClick={() => confirm(tx('screens.FundScreen.21')) && run(deleteExpense(e.id))}>
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </Card>
            </section>
          )}

          {past.length > 0 && (
            <section>
              <SectionHeader title={tx('screens.FundScreen.22')} icon="check" />
              <div className="ip-stack ip-stack--tight">
                {past.map((c) => (
                  <CollectionCard key={c.id} c={c} data={data} kids={myKids} payOf={payOf} onReview={data.canManage ? () => setReview(c) : undefined} />
                ))}
              </div>
            </section>
          )}

          <p className="ip-footnote">
            {data.treasurers.length ? tx('screens.FundScreen.23', { v0: data.treasurers.map(nameOf).join(', ') }) : ''}
            {tx('screens.FundScreen.24')}
          </p>
        </>
      )}
      {!data && !error && <p className="ip-muted">{tx('screens.FundScreen.25')}</p>}

      <CollectionSheet
        open={sheet === 'collection'}
        onClose={() => setSheet(null)}
        onSave={async (c) => {
          await createCollection(teamId, me, c);
          setSheet(null);
          await load();
        }}
      />
      <ExpenseSheet
        open={sheet === 'expense'}
        collections={data?.collections ?? []}
        onClose={() => setSheet(null)}
        onSave={async (e) => {
          await addExpense(teamId, me, e);
          setSheet(null);
          await load();
        }}
      />
      <TreasurersSheet
        open={sheet === 'treasurers'}
        members={members}
        treasurers={data?.treasurers ?? []}
        onClose={() => setSheet(null)}
        onAdd={(u) => run(appointTreasurer(teamId, u))}
        onRemove={(u) => run(removeTreasurer(teamId, u))}
      />
      <PaySheet
        target={paying}
        onClose={() => setPaying(null)}
        onSave={async (method, note) => {
          await reportPayment(paying!.c.id, paying!.p.id, method, note);
          setPaying(null);
          await load();
        }}
      />
      <ReviewSheet
        c={review}
        roster={roster}
        payments={data?.payments ?? []}
        onClose={() => setReview(null)}
        onSet={(p, status, method) => run(setPaymentStatus(review!.id, p, status, method))}
        onStatus={(s) =>
          run(setCollectionStatus(review!.id, s)).then(() => setReview(null))
        }
      />
    </div>
  );
}

function CollectionCard({
  c,
  data,
  kids,
  payOf,
  onPay,
  onReview,
}: {
  c: Collection;
  data: FundData;
  kids: Player[];
  payOf: (c: Collection, p: Player) => Payment | undefined;
  onPay?: (p: Player) => void;
  onReview?: () => void;
}) {
  const s = data.summary.get(c.id);
  const target = collectionTarget(c, s);
  const raised = s?.raised ?? 0;
  const pct = target ? Math.min(100, Math.round((raised / target) * 100)) : 0;
  return (
    <Card>
      <div className="ip-carpool-head">
        <strong>{c.title}</strong>
        {c.status === 'cancelled' ? (
          <Tag tone="neutral">{tx('screens.FundScreen.26')}</Tag>
        ) : c.status === 'closed' ? (
          <Tag tone="neutral">{tx('screens.FundScreen.27')}</Tag>
        ) : c.due_on ? (
          <Tag tone="warning">{tx('screens.FundScreen.28')}{' '}{dateLabel(c.due_on)}</Tag>
        ) : null}
      </div>
      {c.details && <p className="ip-muted">{c.details}</p>}
      <div className="ip-fund-amounts">
        <strong>{shekel(raised)}</strong>
        <span className="ip-muted">
          {tx('screens.FundScreen.29')}{' '}{shekel(target)} · {shekel(c.amount_per_child)}{' '}{tx('screens.FundScreen.30')}{' '}{s?.paid ?? 0}{' '}{tx('screens.FundScreen.29')}{' '}{s?.children ?? 0}
        </span>
      </div>
      <div className="ip-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title}: ${pct}%`}>
        <div className="ip-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {c.status === 'open' && c.pay_link && (
        <p className="ip-muted">
          {tx('screens.FundScreen.31')}{' '}
          {isUrl(c.pay_link) ? (
            <a href={c.pay_link.trim()} target="_blank" rel="noopener noreferrer" dir="ltr">
              {c.pay_link.trim()}
            </a>
          ) : (
            <span dir="auto">{c.pay_link}</span>
          )}
        </p>
      )}
      {kids.map((k) => {
        const p = payOf(c, k);
        const st = p?.status;
        return (
          <div key={k.id} className="ip-carpool-head">
            <span>
              {k.first_name}: {st ? statusLabel[st] : tx('screens.FundScreen.32')}
              {st === 'reported' && p ? ` (${methodLabel[p.method]})` : ''}
            </span>
            {c.status === 'open' && onPay && (!st || st === 'rejected') && (
              <Button variant="primary" size="sm" icon="check" onClick={() => onPay(k)}>
                {tx('screens.FundScreen.33')}
              </Button>
            )}
            {st === 'confirmed' && <Tag tone="lime" icon="check">{tx('screens.FundScreen.34')}</Tag>}
          </div>
        );
      })}
      {onReview && (
        <div className="ip-btn-row">
          <Button variant="ghost" size="sm" icon="team" onClick={onReview}>
            {tx('screens.FundScreen.35')}{s?.reported ? tx('screens.FundScreen.36', { v0: s.reported }) : ''}
          </Button>
        </div>
      )}
    </Card>
  );
}

function PaySheet({
  target,
  onClose,
  onSave,
}: {
  target: { c: Collection; p: Player } | null;
  onClose: () => void;
  onSave: (m: PayMethod, note: string) => Promise<void>;
}) {
  const [method, setMethod] = useState<PayMethod>('bit');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setNote('');
    setError(null);
  }, [target]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave(method, note.trim());
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={target !== null} onClose={onClose} title={target ? tx('screens.FundScreen.37', { v0: target.c.title }) : tx('screens.FundScreen.33')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {target && (
          <p>
            {shekel(target.c.amount_per_child)}{' '}{tx('screens.FundScreen.38')}{' '}{target.p.first_name}{tx('screens.FundScreen.39')}
          </p>
        )}
        <Field label={tx('screens.FundScreen.40')}>
          <select className="ip-input" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
            {(Object.keys(methodLabel) as PayMethod[]).map((m) => (
              <option key={m} value={m}>
                {methodLabel[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tx('screens.FundScreen.41')}>
          <input className="ip-input" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={tx('screens.FundScreen.42')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.FundScreen.43') : tx('screens.FundScreen.44')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function ReviewSheet({
  c,
  roster,
  payments,
  onClose,
  onSet,
  onStatus,
}: {
  c: Collection | null;
  roster: Player[];
  payments: Payment[];
  onClose: () => void;
  onSet: (player: string, status: 'confirmed' | 'rejected' | 'exempt', method?: PayMethod) => void;
  onStatus: (s: 'open' | 'closed' | 'cancelled') => void;
}) {
  const rows = c ? roster.map((p) => ({ p, pay: payments.find((x) => x.collection_id === c.id && x.player_id === p.id) })) : [];
  // waiting for review first, then unpaid, then done
  const rank = (s?: string) => (s === 'reported' ? 0 : !s || s === 'rejected' ? 1 : 2);
  rows.sort((a, b) => rank(a.pay?.status) - rank(b.pay?.status));
  return (
    <BottomSheet open={c !== null} onClose={onClose} title={c ? tx('screens.FundScreen.45', { v0: c.title }) : tx('screens.FundScreen.35')}>
      <div className="ip-form ip-form--sheet">
        {rows.length === 0 && <p className="ip-muted">{tx('screens.FundScreen.46')}</p>}
        {rows.map(({ p, pay }) => (
          <div key={p.id} className="ip-member">
            <span className="ip-list-row-text">
              <span className="ip-list-row-title">
                {p.first_name} {p.last_name}
              </span>
              <span className="ip-list-row-sub">
                {pay ? [statusLabel[pay.status], methodLabel[pay.method], pay.note].filter(Boolean).join(' · ') : tx('screens.FundScreen.32')}
              </span>
            </span>
            <span className="ip-find-actions">
              {pay?.status === 'reported' && (
                <>
                  <Button variant="primary" size="sm" onClick={() => onSet(p.id, 'confirmed')}>
                    {tx('screens.FundScreen.47')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onSet(p.id, 'rejected')}>
                    {tx('screens.FundScreen.48')}
                  </Button>
                </>
              )}
              {(!pay || pay.status === 'rejected') && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => onSet(p.id, 'confirmed', 'cash')}>
                    {tx('screens.FundScreen.49')}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => onSet(p.id, 'exempt')}>
                    {tx('screens.FundScreen.50')}
                  </Button>
                </>
              )}
            </span>
          </div>
        ))}
        {c && (
          <div className="ip-btn-row">
            {c.status === 'open' ? (
              <>
                <Button variant="secondary" onClick={() => onStatus('closed')}>
                  {tx('screens.FundScreen.51')}
                </Button>
                <Button variant="ghost" onClick={() => confirm(tx('screens.FundScreen.52')) && onStatus('cancelled')}>
                  {tx('screens.FundScreen.53')}
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => onStatus('open')}>
                {tx('screens.FundScreen.54')}
              </Button>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

function CollectionSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (c: Parameters<typeof createCollection>[2]) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [amount, setAmount] = useState('');
  const [goal, setGoal] = useState('');
  const [due, setDue] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setTitle('');
      setDetails('');
      setAmount('');
      setGoal('');
      setDue('');
      setError(null);
    }
  }, [open]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const a = Number(amount);
    if (!title.trim()) return setError(tx('screens.FundScreen.55'));
    if (!(a > 0)) return setError(tx('screens.FundScreen.56'));
    setBusy(true);
    try {
      await onSave({ title: title.trim(), details: details.trim(), amount_per_child: a, goal: Number(goal) > 0 ? Number(goal) : null, due_on: due || null, pay_link: link.trim() });
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.FundScreen.12')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.FundScreen.57')}>
          <input className="ip-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={tx('screens.FundScreen.58')} />
        </Field>
        <div className="ip-btn-row">
          {collectionPresets.map((t) => (
            <Button key={t} type="button" variant={title === t ? 'secondary' : 'ghost'} size="sm" onClick={() => setTitle(t)}>
              {t}
            </Button>
          ))}
        </div>
        <div className="ip-field-row">
          <Field label={tx('screens.FundScreen.59')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="50" />
          </Field>
          <Field label={tx('screens.FundScreen.60')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^\d.]/g, ''))} placeholder="₪" />
          </Field>
        </div>
        <Field label={tx('screens.FundScreen.61')}>
          <input className="ip-input" type="date" value={due} min={today()} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label={tx('screens.FundScreen.62')}>
          <input className="ip-input" dir="auto" value={link} onChange={(e) => setLink(e.target.value.slice(0, 300))} placeholder={tx('screens.FundScreen.63')} />
        </Field>
        <p className="ip-footnote">{tx('screens.FundScreen.64')}</p>
        <Field label={tx('screens.FundScreen.65')}>
          <input className="ip-input" value={details} onChange={(e) => setDetails(e.target.value.slice(0, 500))} placeholder={tx('screens.FundScreen.66')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.FundScreen.67') : tx('screens.FundScreen.68')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function ExpenseSheet({
  open,
  collections,
  onClose,
  onSave,
}: {
  open: boolean;
  collections: Collection[];
  onClose: () => void;
  onSave: (e: { title: string; amount: number; spent_on: string; collection_id: string | null }) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [col, setCol] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setTitle('');
      setAmount('');
      setDate(today());
      setError(null);
    }
  }, [open]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError(tx('screens.FundScreen.69'));
    if (!(Number(amount) > 0)) return setError(tx('screens.FundScreen.70'));
    setBusy(true);
    try {
      await onSave({ title: title.trim(), amount: Number(amount), spent_on: date || today(), collection_id: col || null });
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.FundScreen.71')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.FundScreen.72')}>
          <input className="ip-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={tx('screens.FundScreen.73')} />
        </Field>
        <div className="ip-field-row">
          <Field label={tx('screens.FundScreen.74')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label={tx('screens.FundScreen.75')}>
            <input className="ip-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {collections.length > 0 && (
          <Field label={tx('screens.FundScreen.76')}>
            <select className="ip-input" value={col} onChange={(e) => setCol(e.target.value)}>
              <option value="">{tx('screens.FundScreen.77')}</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.FundScreen.67') : tx('screens.FundScreen.78')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function TreasurersSheet({
  open,
  members,
  treasurers,
  onClose,
  onAdd,
  onRemove,
}: {
  open: boolean;
  members: Member[];
  treasurers: string[];
  onClose: () => void;
  onAdd: (u: string) => void;
  onRemove: (u: string) => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.FundScreen.79')}>
      <div className="ip-form ip-form--sheet">
        <p className="ip-muted">{tx('screens.FundScreen.80')}</p>
        {members.map((m) => {
          const t = treasurers.includes(m.user_id);
          return (
            <div key={m.user_id} className="ip-member">
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">{m.full_name}</span>
                <span className="ip-list-row-sub">{[roleLabel[m.role], t && tx('screens.FundScreen.81')].filter(Boolean).join(' · ')}</span>
              </span>
              {t ? (
                <Button variant="ghost" size="sm" onClick={() => onRemove(m.user_id)}>
                  {tx('screens.FundScreen.82')}
                </Button>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => onAdd(m.user_id)}>
                  {tx('screens.FundScreen.83')}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
}

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <div className="ip-backbar">
      <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.FundScreen.84')} onClick={onBack}>
        <Icon name="back" size={20} />
      </button>
      <h1>{title}</h1>
      <span />
    </div>
  );
}
