/**
 * Club treasurer: fee plans (membership, monthly / periodic, one-time),
 * charges per child, payments (recorded or reported by parents), reminders
 * and reports (by team, debtors, CSV).
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BottomSheet } from '../components/shell';
import { Button, Card, EmptyState, SectionHeader, Segmented, StatTile, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import type { ClubData } from '../lib/clubApi';
import {
  addCharge,
  archivePlan,
  assignPlan,
  canClubFinance,
  chargeStateLabel,
  clubFinanceError,
  clubMethodLabel,
  createPlan,
  dmy,
  downloadCsv,
  ils,
  loadClubFinance,
  personName,
  planKindLabel,
  recordPayment,
  reviewPayment,
  sendReminders,
  setChargeStatus,
  type Charge,
  type ClubFinance,
  type ClubPayMethod,
  type PlanInput,
  type PlanKind,
} from '../lib/clubFinanceApi';
import { tx } from '../i18n';

const errText = (e: unknown) => clubFinanceError(e) ?? friendlyError(e);
const today = () => new Date().toISOString().slice(0, 10);
type View = 'debts' | 'reported' | 'plans' | 'report';

export function ClubFinanceSection({ clubId, clubName, data }: { clubId: string; clubName: string; data: ClubData }) {
  const { session } = useAuth();
  const me = session!.user.id;
  const [fin, setFin] = useState<ClubFinance | null>(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [view, setView] = useState<View>('debts');
  const [teamFilter, setTeamFilter] = useState('');
  const [sheet, setSheet] = useState<null | 'plan' | 'charge'>(null);
  const [paying, setPaying] = useState<Charge | null>(null);

  const load = useCallback(async () => {
    try {
      const [l3, l2, l1] = await Promise.all([canClubFinance(clubId, 3), canClubFinance(clubId, 2), canClubFinance(clubId, 1)]);
      setLevel(l3 ? 3 : l2 ? 2 : l1 ? 1 : 0);
      setFin(await loadClubFinance(clubId));
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, [clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setError(null);
    setNote(null);
    try {
      await fn();
      if (done) setNote(done);
      await load();
    } catch (e) {
      setError(errText(e));
    }
  };

  const teamName = useCallback((id: string | null) => data.teams.find((t) => t.id === id)?.name ?? '', [data.teams]);
  const live = useMemo(() => (fin?.charges ?? []).filter((c) => c.state !== 'cancelled' && c.state !== 'waived'), [fin]);
  const filtered = live.filter((c) => !teamFilter || c.team_id === teamFilter);
  const totals = useMemo(() => {
    const charged = filtered.reduce((s, c) => s + c.amount, 0);
    const paid = filtered.reduce((s, c) => s + c.paid, 0);
    const overdue = filtered.filter((c) => c.state === 'overdue' || (c.state === 'partial' && c.due_on < today()));
    return { charged, paid, open: charged - paid, overdue: overdue.reduce((s, c) => s + c.balance, 0), overdueCount: overdue.length };
  }, [filtered]);
  const reported = (fin?.payments ?? []).filter((p) => p.status === 'reported');
  const chargeById = useMemo(() => new Map((fin?.charges ?? []).map((c) => [c.id, c])), [fin]);

  if (!fin) return error ? <Err error={error} /> : <p className="ip-muted">{tx('screens.ClubFinanceSection.0')}</p>;
  if (level === 0) return <EmptyState icon="wallet" title={tx('screens.ClubFinanceSection.1')} text={tx('screens.ClubFinanceSection.2')} />;

  const debts = filtered.filter((c) => c.balance > 0).sort((a, b) => a.due_on.localeCompare(b.due_on));

  return (
    <section className="ip-stack">
      <div className="ip-stats ip-stats--compact">
        <StatTile value={ils(totals.paid)} label={tx('screens.ClubFinanceSection.3')} />
        <StatTile value={ils(totals.open)} label={tx('screens.ClubFinanceSection.4')} />
        <StatTile value={ils(totals.overdue)} label={tx('screens.ClubFinanceSection.5', { v0: totals.overdueCount })} accent={totals.overdue > 0} />
      </div>

      {data.teams.length > 1 && (
        <Field label={tx('screens.ClubFinanceSection.6')}>
          <select className="ip-input" value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
            <option value="">{tx('screens.ClubFinanceSection.7')}</option>
            {data.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Segmented
        label={tx('screens.ClubFinanceSection.8')}
        value={view}
        onChange={setView}
        items={[
          { id: 'debts', label: tx('screens.ClubFinanceSection.9') },
          { id: 'reported', label: reported.length ? tx('screens.ClubFinanceSection.10', { v0: reported.length }) : tx('screens.ClubFinanceSection.11') },
          { id: 'plans', label: tx('screens.ClubFinanceSection.12') },
          { id: 'report', label: tx('screens.ClubFinanceSection.13') },
        ]}
      />
      <Err error={error} />
      {note && <p className="ip-muted" role="status">{note}</p>}

      {view === 'debts' && (
        <>
          {level >= 3 && (
            <div className="ip-btn-row">
              <Button variant="primary" icon="bell" disabled={!totals.overdueCount} onClick={() => run(() => sendReminders(clubId).then((n) => setNote(n ? tx('screens.ClubFinanceSection.14', { v0: n }) : tx('screens.ClubFinanceSection.15'))))}>
                {tx('screens.ClubFinanceSection.16')}
              </Button>
              <Button variant="secondary" icon="plus" onClick={() => setSheet('charge')}>
                {tx('screens.ClubFinanceSection.17')}
              </Button>
            </div>
          )}
          {debts.length === 0 ? (
            <EmptyState icon="check" title={tx('screens.ClubFinanceSection.18')} text={fin.plans.length ? tx('screens.ClubFinanceSection.19') : tx('screens.ClubFinanceSection.20')} />
          ) : (
            <Card padded={false}>
              {debts.map((c) => {
                const p = fin.people.get(c.player_id);
                const last = fin.lastReminder.get(c.id);
                return (
                  <div key={c.id} className="ip-member">
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">
                        {personName(p)} · {ils(c.balance)}
                      </span>
                      <span className="ip-list-row-sub">
                        {[c.title, teamName(c.team_id), tx('screens.ClubFinanceSection.21', { v0: dmy(c.due_on) }), chargeStateLabel[c.state], c.reported > 0 && tx('screens.ClubFinanceSection.22', { v0: ils(c.reported) }), last && tx('screens.ClubFinanceSection.23', { v0: dmy(last) })].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="ip-find-actions">
                      {level >= 2 && (
                        <Button variant="primary" size="sm" onClick={() => setPaying(c)}>
                          {tx('screens.ClubFinanceSection.24')}
                        </Button>
                      )}
                      {level >= 3 && (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => run(() => sendReminders(clubId, [c.id]).then((n) => setNote(n ? tx('screens.ClubFinanceSection.25') : tx('screens.ClubFinanceSection.26'))))}>
                            {tx('screens.ClubFinanceSection.27')}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => confirm(tx('screens.ClubFinanceSection.28')) && run(() => setChargeStatus(c.id, 'waived'))}>
                            {tx('screens.ClubFinanceSection.29')}
                          </Button>
                        </>
                      )}
                    </span>
                  </div>
                );
              })}
            </Card>
          )}
        </>
      )}

      {view === 'reported' &&
        (reported.length === 0 ? (
          <EmptyState icon="check" title={tx('screens.ClubFinanceSection.30')} text={tx('screens.ClubFinanceSection.31')} />
        ) : (
          <Card padded={false}>
            {reported.map((p) => {
              const c = chargeById.get(p.charge_id);
              return (
                <div key={p.id} className="ip-member">
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">
                      {personName(fin.people.get(p.player_id))} · {ils(p.amount)}
                    </span>
                    <span className="ip-list-row-sub">{[c?.title, clubMethodLabel[p.method], dmy(p.created_at), p.note].filter(Boolean).join(' · ')}</span>
                  </span>
                  {level >= 3 && (
                    <span className="ip-find-actions">
                      <Button variant="primary" size="sm" onClick={() => run(() => reviewPayment(p.id, 'confirmed'))}>
                        {tx('screens.ClubFinanceSection.32')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => run(() => reviewPayment(p.id, 'rejected'))}>
                        {tx('screens.ClubFinanceSection.33')}
                      </Button>
                    </span>
                  )}
                </div>
              );
            })}
          </Card>
        ))}

      {view === 'plans' && (
        <>
          {level >= 3 && (
            <div className="ip-btn-row">
              <Button variant="primary" icon="plus" onClick={() => setSheet('plan')}>
                {tx('screens.ClubFinanceSection.34')}
              </Button>
            </div>
          )}
          {fin.plans.length === 0 ? (
            <EmptyState icon="wallet" title={tx('screens.ClubFinanceSection.35')} text={tx('screens.ClubFinanceSection.36')} />
          ) : (
            <div className="ip-stack ip-stack--tight">
              {fin.plans.map((pl) => {
                const of = fin.charges.filter((c) => c.plan_id === pl.id && c.state !== 'cancelled');
                const kids = new Set(of.map((c) => c.player_id)).size;
                const paid = of.reduce((s, c) => s + c.paid, 0);
                const total = of.filter((c) => c.state !== 'waived').reduce((s, c) => s + c.amount, 0);
                return (
                  <Card key={pl.id}>
                    <div className="ip-carpool-head">
                      <strong>{pl.title}</strong>
                      <Tag tone="blue">{planKindLabel[pl.kind]}</Tag>
                    </div>
                    <p className="ip-muted">
                      {[
                        pl.installments > 1 ? tx('screens.ClubFinanceSection.37', { v0: pl.installments, v1: ils(pl.amount), v2: pl.interval_months === 1 ? tx('screens.ClubFinanceSection.99') : tx('screens.ClubFinanceSection.100', { v0: pl.interval_months }) }) : ils(pl.amount),
                        tx('screens.ClubFinanceSection.38', { v0: dmy(pl.first_due_on) }),
                        pl.team_id ? teamName(pl.team_id) : pl.program_id ? data.programs.find((x) => x.id === pl.program_id)?.name : tx('screens.ClubFinanceSection.7'),
                        pl.season && tx('screens.ClubFinanceSection.39', { v0: pl.season }),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="ip-muted">
                      {kids}{' '}{tx('screens.ClubFinanceSection.40')}{' '}{ils(paid)}{' '}{tx('screens.ClubFinanceSection.41')}{' '}{ils(total)}
                    </p>
                    {level >= 3 && (
                      <div className="ip-btn-row">
                        <Button variant="secondary" size="sm" onClick={() => run(() => assignPlan(pl.id).then((n) => setNote(n ? tx('screens.ClubFinanceSection.42', { v0: n }) : tx('screens.ClubFinanceSection.43'))))}>
                          {tx('screens.ClubFinanceSection.44')}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => confirm(tx('screens.ClubFinanceSection.45')) && run(() => archivePlan(pl.id))}>
                          {tx('screens.ClubFinanceSection.46')}
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {view === 'report' && <Report fin={fin} data={data} clubName={clubName} teamName={teamName} />}

      <PlanSheet
        open={sheet === 'plan'}
        data={data}
        onClose={() => setSheet(null)}
        onSave={async (p, assign) => {
          const id = await createPlan(clubId, me, p);
          const n = assign ? await assignPlan(id) : 0;
          setSheet(null);
          setNote(assign ? tx('screens.ClubFinanceSection.47', { v0: n }) : tx('screens.ClubFinanceSection.48'));
          await load();
        }}
      />
      <ChargeSheet
        open={sheet === 'charge'}
        data={data}
        onClose={() => setSheet(null)}
        onSave={async (c) => {
          await addCharge(clubId, c);
          setSheet(null);
          await load();
        }}
      />
      <RecordSheet
        charge={paying}
        who={paying ? personName(fin.people.get(paying.player_id)) : ''}
        onClose={() => setPaying(null)}
        onSave={async (amount, method, on, n) => {
          await recordPayment(paying!.id, amount, method, on, n);
          setPaying(null);
          await load();
        }}
      />
    </section>
  );
}

function Report({ fin, data, clubName, teamName }: { fin: ClubFinance; data: ClubData; clubName: string; teamName: (id: string | null) => string }) {
  const live = fin.charges.filter((c) => c.state !== 'cancelled' && c.state !== 'waived');
  const byTeam = new Map<string, { charged: number; paid: number; debtors: Set<string> }>();
  for (const c of live) {
    const k = c.team_id ?? '';
    const r = byTeam.get(k) ?? { charged: 0, paid: 0, debtors: new Set<string>() };
    r.charged += c.amount;
    r.paid += c.paid;
    if (c.balance > 0 && c.due_on < today()) r.debtors.add(c.player_id);
    byTeam.set(k, r);
  }
  const csv = () =>
    downloadCsv(tx('screens.ClubFinanceSection.49', { v0: clubName, v1: today() }), [
      [tx('screens.ClubFinanceSection.50'), tx('screens.ClubFinanceSection.51'), tx('screens.ClubFinanceSection.52'), tx('screens.ClubFinanceSection.6'), tx('screens.ClubFinanceSection.53'), tx('screens.ClubFinanceSection.54'), tx('screens.ClubFinanceSection.55'), tx('screens.ClubFinanceSection.56'), tx('screens.ClubFinanceSection.57'), tx('screens.ClubFinanceSection.58')],
      ...fin.charges.map((c) => {
        const p = fin.people.get(c.player_id);
        return [personName(p), p?.birth_year ?? '', p?.parents ?? '', teamName(c.team_id), c.title, c.amount, c.paid, c.balance, c.due_on, chargeStateLabel[c.state]];
      }),
    ]);
  return (
    <>
      <div className="ip-btn-row">
        <Button variant="secondary" icon="arrow" onClick={csv}>
          {tx('screens.ClubFinanceSection.59')}
        </Button>
      </div>
      <SectionHeader title={tx('screens.ClubFinanceSection.60')} icon="team" />
      <Card padded={false}>
        {[...byTeam.entries()].map(([team, r]) => (
          <div key={team} className="ip-member">
            <span className="ip-list-row-text">
              <span className="ip-list-row-title">{teamName(team || null) || (team ? tx('screens.ClubFinanceSection.6') : tx('screens.ClubFinanceSection.61'))}</span>
              <span className="ip-list-row-sub">
                {tx('screens.ClubFinanceSection.62')}{' '}{ils(r.paid)}{' '}{tx('screens.ClubFinanceSection.41')}{' '}{ils(r.charged)} · {r.debtors.size}{' '}{tx('screens.ClubFinanceSection.63')}
              </span>
            </span>
            <strong>{r.charged ? Math.round((r.paid / r.charged) * 100) : 100}%</strong>
          </div>
        ))}
        {byTeam.size === 0 && <p className="ip-muted ip-pad">{tx('screens.ClubFinanceSection.64')}</p>}
      </Card>
      <SectionHeader title={tx('screens.ClubFinanceSection.65')} icon="wallet" />
      <Card padded={false}>
        {fin.payments.filter((p) => p.status === 'confirmed').slice(0, 20).map((p) => (
          <div key={p.id} className="ip-member">
            <span className="ip-list-row-text">
              <span className="ip-list-row-title">{personName(fin.people.get(p.player_id))}</span>
              <span className="ip-list-row-sub">{[fin.charges.find((c) => c.id === p.charge_id)?.title, clubMethodLabel[p.method], dmy(p.paid_on)].join(' · ')}</span>
            </span>
            <strong>{ils(p.amount)}</strong>
          </div>
        ))}
        {!fin.payments.some((p) => p.status === 'confirmed') && <p className="ip-muted ip-pad">{tx('screens.ClubFinanceSection.66')}</p>}
      </Card>
      <p className="ip-footnote">
        {data.teams.length}{' '}{tx('screens.ClubFinanceSection.67')}
      </p>
    </>
  );
}

function PlanSheet({ open, data, onClose, onSave }: { open: boolean; data: ClubData; onClose: () => void; onSave: (p: PlanInput, assign: boolean) => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<PlanKind>('membership');
  const [amount, setAmount] = useState('');
  const [count, setCount] = useState('10');
  const [every, setEvery] = useState('1');
  const [first, setFirst] = useState(today());
  const [scope, setScope] = useState('');
  const [season, setSeason] = useState('');
  const [assign, setAssign] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setTitle('');
      setAmount('');
      setError(null);
    }
  }, [open]);
  const multi = kind === 'monthly' || kind === 'periodic';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError(tx('screens.ClubFinanceSection.68'));
    if (!(Number(amount) > 0)) return setError(tx('screens.ClubFinanceSection.69'));
    const [kindOfScope, id] = scope.split(':');
    setBusy(true);
    try {
      await onSave(
        {
          title: title.trim(),
          kind,
          amount: Number(amount),
          installments: multi ? Math.max(1, Math.min(24, Number(count) || 1)) : 1,
          interval_months: kind === 'monthly' ? 1 : multi ? Math.max(1, Math.min(12, Number(every) || 1)) : 1,
          first_due_on: first || today(),
          season: season.trim(),
          notes: '',
          program_id: kindOfScope === 'p' ? id : null,
          team_id: kindOfScope === 't' ? id : null,
        },
        assign,
      );
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.ClubFinanceSection.34')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.ClubFinanceSection.70')}>
          <input className="ip-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={tx('screens.ClubFinanceSection.71')} />
        </Field>
        <Field label={tx('screens.ClubFinanceSection.72')}>
          <select className="ip-input" value={kind} onChange={(e) => setKind(e.target.value as PlanKind)}>
            {(Object.keys(planKindLabel) as PlanKind[]).map((k) => (
              <option key={k} value={k}>
                {planKindLabel[k]}
              </option>
            ))}
          </select>
        </Field>
        <div className="ip-field-row">
          <Field label={multi ? tx('screens.ClubFinanceSection.73') : tx('screens.ClubFinanceSection.74')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          {multi && (
            <Field label={tx('screens.ClubFinanceSection.75')}>
              <input className="ip-input" inputMode="numeric" dir="ltr" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            </Field>
          )}
          {kind === 'periodic' && (
            <Field label={tx('screens.ClubFinanceSection.76')}>
              <input className="ip-input" inputMode="numeric" dir="ltr" value={every} onChange={(e) => setEvery(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            </Field>
          )}
        </div>
        <div className="ip-field-row">
          <Field label={multi ? tx('screens.ClubFinanceSection.77') : tx('screens.ClubFinanceSection.78')}>
            <input className="ip-input" type="date" value={first} onChange={(e) => setFirst(e.target.value)} />
          </Field>
          <Field label={tx('screens.ClubFinanceSection.79')}>
            <input className="ip-input" dir="ltr" value={season} onChange={(e) => setSeason(e.target.value.slice(0, 20))} placeholder="2026/27" />
          </Field>
        </div>
        <Field label={tx('screens.ClubFinanceSection.80')}>
          <select className="ip-input" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">{tx('screens.ClubFinanceSection.81')}</option>
            {data.programs.map((p) => (
              <option key={p.id} value={`p:${p.id}`}>
                {tx('screens.ClubFinanceSection.82')}{' '}{p.name}
              </option>
            ))}
            {data.teams.map((t) => (
              <option key={t.id} value={`t:${t.id}`}>
                {tx('screens.ClubFinanceSection.83')}{' '}{t.name}
              </option>
            ))}
          </select>
        </Field>
        <label className="ip-check">
          <input type="checkbox" checked={assign} onChange={(e) => setAssign(e.target.checked)} />{' '}{tx('screens.ClubFinanceSection.84')}
        </label>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.ClubFinanceSection.85') : tx('screens.ClubFinanceSection.86')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function ChargeSheet({ open, data, onClose, onSave }: { open: boolean; data: ClubData; onClose: () => void; onSave: (c: { player: string; title: string; amount: number; due: string; team: string | null }) => Promise<void> }) {
  const players = useMemo(() => {
    const m = new Map<string, { id: string; name: string; team: string }>();
    for (const a of data.assignments) if (!m.has(a.player_id) || a.is_primary) m.set(a.player_id, { id: a.player_id, name: `${a.player.first_name} ${a.player.last_name}`.trim(), team: a.team_id });
    return [...m.values()].sort((x, y) => x.name.localeCompare(y.name, 'he'));
  }, [data.assignments]);
  const [player, setPlayer] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setPlayer(players[0]?.id ?? '');
      setTitle('');
      setAmount('');
      setError(null);
    }
  }, [open, players]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!player) return setError(tx('screens.ClubFinanceSection.87'));
    if (!title.trim() || !(Number(amount) > 0)) return setError(tx('screens.ClubFinanceSection.88'));
    setBusy(true);
    try {
      await onSave({ player, title: title.trim(), amount: Number(amount), due, team: players.find((p) => p.id === player)?.team ?? null });
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.ClubFinanceSection.17')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.ClubFinanceSection.50')}>
          <select className="ip-input" value={player} onChange={(e) => setPlayer(e.target.value)}>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tx('screens.ClubFinanceSection.89')}>
          <input className="ip-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} placeholder={tx('screens.ClubFinanceSection.90')} />
        </Field>
        <div className="ip-field-row">
          <Field label={tx('screens.ClubFinanceSection.74')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label={tx('screens.ClubFinanceSection.78')}>
            <input className="ip-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.ClubFinanceSection.85') : tx('screens.ClubFinanceSection.91')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function RecordSheet({ charge, who, onClose, onSave }: { charge: Charge | null; who: string; onClose: () => void; onSave: (amount: number, method: ClubPayMethod, on: string, note: string) => Promise<void> }) {
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ClubPayMethod>('cash');
  const [on, setOn] = useState(today());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (charge) {
      setAmount(String(charge.balance));
      setOn(today());
      setNote('');
      setError(null);
    }
  }, [charge]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!(Number(amount) > 0)) return setError(tx('screens.ClubFinanceSection.69'));
    setBusy(true);
    try {
      await onSave(Number(amount), method, on, note.trim());
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <BottomSheet open={charge !== null} onClose={onClose} title={charge ? tx('screens.ClubFinanceSection.92', { v0: who }) : tx('screens.ClubFinanceSection.24')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {charge && (
          <p>
            {charge.title}{' '}{tx('screens.ClubFinanceSection.93')}{' '}{ils(charge.balance)}
          </p>
        )}
        <div className="ip-field-row">
          <Field label={tx('screens.ClubFinanceSection.74')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label={tx('screens.ClubFinanceSection.94')}>
            <input className="ip-input" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
          </Field>
        </div>
        <Field label={tx('screens.ClubFinanceSection.95')}>
          <select className="ip-input" value={method} onChange={(e) => setMethod(e.target.value as ClubPayMethod)}>
            {(Object.keys(clubMethodLabel) as ClubPayMethod[])
              .filter((m) => m !== 'provider')
              .map((m) => (
                <option key={m} value={m}>
                  {clubMethodLabel[m]}
                </option>
              ))}
          </select>
        </Field>
        <Field label={tx('screens.ClubFinanceSection.96')}>
          <input className="ip-input" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={tx('screens.ClubFinanceSection.97')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.ClubFinanceSection.85') : tx('screens.ClubFinanceSection.98')}
        </Button>
      </form>
    </BottomSheet>
  );
}
