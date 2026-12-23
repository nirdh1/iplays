/**
 * A family's own costs for one child: the program's annual fee and what was
 * paid toward it, plus kit, tournaments, rides etc., and the confirmed team
 * fund payments. Private to the child's parents (RLS on child_costs).
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, SectionHeader } from '../components/ui';
import { BottomSheet } from '../components/shell';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import { supabase } from '../lib/supabase';
import {
  addChildCost,
  costKindLabel,
  deleteChildCost,
  fundError,
  loadChildCosts,
  shekel,
  type ChildCost,
  type CostKind,
  type FundPaid,
} from '../lib/fundApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => fundError(e) ?? friendlyError(e);
const today = () => new Date().toISOString().slice(0, 10);
const dateLabel = (ymd: string) => new Date(`${ymd.slice(0, 10)}T12:00:00`).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });

export function CostsScreen({ playerId, onBack }: { playerId: string; onBack: () => void }) {
  const { session, teams } = useAuth();
  const me = session!.user.id;
  const [name, setName] = useState('');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [costs, setCosts] = useState<ChildCost[] | null>(null);
  const [fund, setFund] = useState<FundPaid[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | CostKind>(null);

  const load = useCallback(async () => {
    try {
      const [p, a, c] = await Promise.all([
        supabase!.from('players').select('first_name, last_name').eq('id', playerId).maybeSingle(),
        supabase!.from('player_assignments').select('team_id').eq('player_id', playerId).is('ended_on', null),
        loadChildCosts(playerId),
      ]);
      if (p.data) setName(`${p.data.first_name} ${p.data.last_name}`.trim());
      setTeamIds((a.data ?? []).map((x) => x.team_id as string));
      setCosts(c.costs);
      setFund(c.fund);
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, [playerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const myTeams = teams.filter((t) => teamIds.includes(t.id));
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name;
  const fees = costs?.filter((c) => c.kind === 'annual_fee') ?? [];
  const feePaid = costs?.filter((c) => c.kind === 'fee_payment').reduce((s, c) => s + c.amount, 0) ?? 0;
  const feeTotal = fees.reduce((s, c) => s + c.amount, 0);
  const other = costs?.filter((c) => c.kind !== 'annual_fee' && c.kind !== 'fee_payment') ?? [];
  const spent = feePaid + other.reduce((s, c) => s + c.amount, 0) + fund.reduce((s, f) => s + f.amount, 0);

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.CostsScreen.0')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{name ? tx('screens.CostsScreen.1', { v0: name.split(' ')[0] }) : tx('screens.CostsScreen.2')}</h1>
        <span />
      </div>
      <p className="ip-muted">{tx('screens.CostsScreen.3')}</p>
      {error && <p className="ip-error" role="alert">{error}</p>}

      {costs && (
        <>
          <div className="ip-stats ip-stats--compact">
            <div className="ip-stat">
              <span className="ip-stat-value">{shekel(feeTotal)}</span>
              <span className="ip-stat-label">{tx('screens.CostsScreen.4')}</span>
            </div>
            <div className={`ip-stat ${feeTotal - feePaid > 0 ? 'ip-stat--accent' : ''}`}>
              <span className="ip-stat-value">{feeTotal - feePaid > 0 ? shekel(feeTotal - feePaid) : '✓'}</span>
              <span className="ip-stat-label">{feeTotal - feePaid > 0 ? tx('screens.CostsScreen.5') : tx('screens.CostsScreen.6')}</span>
            </div>
            <div className="ip-stat">
              <span className="ip-stat-value">{shekel(spent)}</span>
              <span className="ip-stat-label">{tx('screens.CostsScreen.7')}</span>
            </div>
          </div>

          <div className="ip-btn-row">
            <Button variant="primary" icon="plus" onClick={() => setSheet(fees.length ? 'fee_payment' : 'annual_fee')}>
              {fees.length ? tx('screens.CostsScreen.8') : tx('screens.CostsScreen.9')}
            </Button>
            <Button variant="secondary" icon="wallet" onClick={() => setSheet('kit')}>
              {tx('screens.CostsScreen.10')}
            </Button>
            {fees.length > 0 && (
              <Button variant="ghost" onClick={() => setSheet('annual_fee')}>
                {tx('screens.CostsScreen.11')}
              </Button>
            )}
          </div>

          <section>
            <SectionHeader title={tx('screens.CostsScreen.12')} icon="team" />
            {fees.length === 0 ? (
              <EmptyState icon="wallet" title={tx('screens.CostsScreen.13')} text={tx('screens.CostsScreen.14')} />
            ) : (
              <CostList items={costs.filter((c) => c.kind === 'annual_fee' || c.kind === 'fee_payment')} teamName={teamName} onDelete={(id) => deleteChildCost(id).then(load).catch((e) => setError(errText(e)))} />
            )}
          </section>

          {(other.length > 0 || fund.length > 0) && (
            <section>
              <SectionHeader title={tx('screens.CostsScreen.15')} icon="wallet" />
              {other.length > 0 && <CostList items={other} teamName={teamName} onDelete={(id) => deleteChildCost(id).then(load).catch((e) => setError(errText(e)))} />}
              {fund.length > 0 && (
                <Card padded={false}>
                  {fund.map((f) => (
                    <div key={f.id} className="ip-member">
                      <span className="ip-list-row-text">
                        <span className="ip-list-row-title">{f.title}</span>
                        <span className="ip-list-row-sub">{[tx('screens.CostsScreen.16'), teamName(f.team_id), f.at && dateLabel(f.at)].filter(Boolean).join(' · ')}</span>
                      </span>
                      <strong>{shekel(f.amount)}</strong>
                    </div>
                  ))}
                </Card>
              )}
            </section>
          )}
        </>
      )}
      {!costs && !error && <p className="ip-muted">{tx('screens.CostsScreen.17')}</p>}

      <CostSheet
        kind={sheet}
        teams={myTeams}
        onClose={() => setSheet(null)}
        onSave={async (c) => {
          await addChildCost(me, { ...c, player_id: playerId });
          setSheet(null);
          await load();
        }}
      />
    </div>
  );
}

function CostList({ items, teamName, onDelete }: { items: ChildCost[]; teamName: (id: string | null) => string | undefined; onDelete: (id: string) => void }) {
  return (
    <Card padded={false}>
      {items.map((c) => (
        <div key={c.id} className="ip-member">
          <span className="ip-list-row-text">
            <span className="ip-list-row-title">{c.title || costKindLabel[c.kind]}</span>
            <span className="ip-list-row-sub">
              {[c.title && costKindLabel[c.kind], teamName(c.team_id), c.season && tx('screens.CostsScreen.18', { v0: c.season }), dateLabel(c.spent_on), c.note].filter(Boolean).join(' · ')}
            </span>
          </span>
          <strong>{shekel(c.amount)}</strong>
          <button type="button" className="ip-icon-btn ip-icon-btn--plain" aria-label={tx('screens.CostsScreen.19')} onClick={() => confirm(tx('screens.CostsScreen.20')) && onDelete(c.id)}>
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </Card>
  );
}

function CostSheet({
  kind,
  teams,
  onClose,
  onSave,
}: {
  kind: CostKind | null;
  teams: { id: string; name: string; season: string }[];
  onClose: () => void;
  onSave: (c: Omit<ChildCost, 'id' | 'player_id'>) => Promise<void>;
}) {
  const [k, setK] = useState<CostKind>('kit');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [team, setTeam] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!kind) return;
    setK(kind);
    setTitle('');
    setAmount('');
    setDate(today());
    setNote('');
    setTeam(teams[0]?.id ?? '');
    setError(null);
  }, [kind, teams]);
  const isFee = k === 'annual_fee';
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!(Number(amount) > 0)) return setError(tx('screens.CostsScreen.21'));
    setBusy(true);
    try {
      const t = teams.find((x) => x.id === team);
      await onSave({ kind: k, title: title.trim(), amount: Number(amount), spent_on: date || today(), team_id: t?.id ?? null, season: t?.season ?? '', note: note.trim() });
    } catch (x) {
      setError(errText(x));
    } finally {
      setBusy(false);
    }
  }
  const kinds = (Object.keys(costKindLabel) as CostKind[]).filter((x) => (kind === 'annual_fee' || kind === 'fee_payment' ? x === 'annual_fee' || x === 'fee_payment' : x !== 'annual_fee' && x !== 'fee_payment'));
  return (
    <BottomSheet open={kind !== null} onClose={onClose} title={isFee ? tx('screens.CostsScreen.4') : k === 'fee_payment' ? tx('screens.CostsScreen.8') : tx('screens.CostsScreen.22')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.CostsScreen.23')}>
          <select className="ip-input" value={k} onChange={(e) => setK(e.target.value as CostKind)}>
            {kinds.map((x) => (
              <option key={x} value={x}>
                {costKindLabel[x]}
              </option>
            ))}
          </select>
        </Field>
        {teams.length > 0 && (
          <Field label={tx('screens.CostsScreen.24')}>
            <select className="ip-input" value={team} onChange={(e) => setTeam(e.target.value)}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
              <option value="">{tx('screens.CostsScreen.25')}</option>
            </select>
          </Field>
        )}
        <div className="ip-field-row">
          <Field label={isFee ? tx('screens.CostsScreen.26') : tx('screens.CostsScreen.27')}>
            <input className="ip-input" inputMode="decimal" dir="ltr" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder={isFee ? '3200' : ''} />
          </Field>
          <Field label={tx('screens.CostsScreen.28')}>
            <input className="ip-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label={tx('screens.CostsScreen.29')}>
          <input className="ip-input" value={title} onChange={(e) => setTitle(e.target.value.slice(0, 80))} placeholder={isFee ? tx('screens.CostsScreen.30') : k === 'fee_payment' ? tx('screens.CostsScreen.31') : tx('screens.CostsScreen.32')} />
        </Field>
        <Field label={tx('screens.CostsScreen.33')}>
          <input className="ip-input" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={tx('screens.CostsScreen.34')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.CostsScreen.35') : tx('screens.CostsScreen.36')}
        </Button>
      </form>
    </BottomSheet>
  );
}
