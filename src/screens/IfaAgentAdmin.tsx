/**
 * #ifa — local agent (pilot): "הרץ בדיקה" asks the collector on the owner's
 * computer to load a team's roster page. The agent sends back a dry run only;
 * the import happens here, on a click. The web app cannot reach the computer
 * itself, so a request waits until the agent runs (every few minutes while the
 * computer is on).
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, SectionHeader, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  applyIfaRequest,
  cancelIfaRequest,
  createAgentKey,
  getAgentKeys,
  getSyncRequests,
  requestIfaSync,
  revokeAgentKey,
  type AgentKey,
  type RosterChangeRow,
  type RosterSyncResult,
  type SyncRequest,
} from '../lib/ifaApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const fmt = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { dateStyle: 'short', timeStyle: 'short' });

const reqStatus: Record<SyncRequest['status'], { label: string; tone: 'lime' | 'warning' | 'live' | 'neutral' | 'blue' }> = {
  pending: { label: tx('screens.IfaAgentAdmin.0'), tone: 'neutral' },
  claimed: { label: tx('screens.IfaAgentAdmin.1'), tone: 'blue' },
  checked: { label: tx('screens.IfaAgentAdmin.2'), tone: 'warning' },
  applied: { label: tx('screens.IfaAgentAdmin.3'), tone: 'lime' },
  failed: { label: tx('screens.IfaAgentAdmin.4'), tone: 'live' },
  canceled: { label: tx('screens.IfaAgentAdmin.5'), tone: 'neutral' },
};

export function IfaAgentAdmin({ onChanged }: { onChanged: () => void }) {
  const [keys, setKeys] = useState<AgentKey[]>([]);
  const [requests, setRequests] = useState<SyncRequest[]>([]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [form, setForm] = useState({ teamId: '7491', seasonId: '28' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [k, r] = await Promise.all([getAgentKeys(), getSyncRequests()]);
      setKeys(k);
      setRequests(r);
    } catch (e) {
      // the agent SQL is not installed yet: hide the section quietly
      const code = (e as { code?: string }).code;
      if (code === 'PGRST205' || code === '42P01' || code === 'PGRST202') setMissing(true);
      else setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const waiting = requests.some((r) => r.status === 'pending' || r.status === 'claimed');
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(t);
  }, [waiting, load]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
      onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const active = keys.filter((k) => !k.revoked_at);
  const lastSeen = active.map((k) => k.last_seen_at).filter(Boolean).sort().pop() ?? null;
  const ready = /^\d+$/.test(form.teamId) && /^\d+$/.test(form.seasonId);

  if (missing) return null;

  return (
    <section>
      <SectionHeader title={tx('screens.IfaAgentAdmin.6')} icon="clock" />
      <Card>
        <div className="ip-form">
          <p className="ip-muted">
            {tx('screens.IfaAgentAdmin.7')}
          </p>

          <div className="ip-agent-status">
            {active.length === 0 ? (
              <Tag tone="warning">{tx('screens.IfaAgentAdmin.8')}</Tag>
            ) : lastSeen ? (
              <Tag tone="lime">{tx('screens.IfaAgentAdmin.9')}{' '}{fmt(lastSeen)}</Tag>
            ) : (
              <Tag tone="neutral">{tx('screens.IfaAgentAdmin.10')}</Tag>
            )}
          </div>

          <div className="ip-field-row">
            <Field label={tx('screens.IfaAgentAdmin.11')}>
              <input className="ip-input" dir="ltr" inputMode="numeric" value={form.teamId} onChange={(e) => setForm({ ...form, teamId: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <Field label={tx('screens.IfaAgentAdmin.12')}>
              <input className="ip-input" dir="ltr" inputMode="numeric" value={form.seasonId} onChange={(e) => setForm({ ...form, seasonId: e.target.value.replace(/\D/g, '') })} />
            </Field>
          </div>
          <Button variant="primary" block disabled={!ready || busy} onClick={() => void act(() => requestIfaSync(Number(form.teamId), Number(form.seasonId)))}>
            {tx('screens.IfaAgentAdmin.13')}
          </Button>
          <Err error={error} />

          {requests.length > 0 && (
            <ul className="ip-agent-requests">
              {requests.map((r) => (
                <li key={r.id}>
                  <div className="ip-agent-request-head">
                    <strong>
                      {tx('screens.IfaAgentAdmin.14')}{' '}{r.ifa_team_id} · {fmt(r.requested_at)}
                    </strong>
                    <Tag tone={reqStatus[r.status].tone}>{reqStatus[r.status].label}</Tag>
                  </div>
                  {(r.status === 'pending' || r.status === 'claimed') && (
                    <p className="ip-muted">
                      {active.length === 0 ? tx('screens.IfaAgentAdmin.15') : tx('screens.IfaAgentAdmin.16')}{' '}
                      <button type="button" className="ip-link-btn" disabled={busy} onClick={() => void act(() => cancelIfaRequest(r.id))}>
                        {tx('screens.IfaAgentAdmin.17')}
                      </button>
                    </p>
                  )}
                  {r.status === 'failed' && <p className="ip-muted" dir="auto">{r.error}</p>}
                  {r.status === 'checked' && r.result && (
                    <>
                      {r.fetch_info.fetched_at && (
                        <p className="ip-footnote">
                          {tx('screens.IfaAgentAdmin.18')}{' '}{fmt(r.fetch_info.fetched_at)} · HTTP {r.fetch_info.http_status} · {r.fetch_info.players}{' '}{tx('screens.IfaAgentAdmin.19')}
                        </p>
                      )}
                      <RosterCheck r={r.result} />
                      <div className="ip-field-row">
                        <Button variant="primary" block disabled={busy} onClick={() => void act(() => applyIfaRequest(r.id))}>
                          {tx('screens.IfaAgentAdmin.20')}
                        </Button>
                        <Button variant="secondary" block disabled={busy} onClick={() => void act(() => cancelIfaRequest(r.id))}>
                          {tx('screens.IfaAgentAdmin.21')}
                        </Button>
                      </div>
                    </>
                  )}
                  {r.status === 'applied' && r.applied_result?.summary && (
                    <p className="ip-muted">
                      {r.applied_result.summary.added}{' '}{tx('screens.IfaAgentAdmin.22')}{' '}{r.applied_result.summary.missing}{' '}{tx('screens.IfaAgentAdmin.23')}{' '}{r.applied_result.summary.returned}{' '}{tx('screens.IfaAgentAdmin.24')}{' '}
                      {r.applied_result.summary.renamed}{' '}{tx('screens.IfaAgentAdmin.25')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          <details className="ip-agent-keys">
            <summary>{tx('screens.IfaAgentAdmin.26')}</summary>
            <p className="ip-footnote">
              {tx('screens.IfaAgentAdmin.27')}
            </p>
            {active.map((k) => (
              <div key={k.id} className="ip-agent-request-head">
                <span>
                  {k.name}{' '}{tx('screens.IfaAgentAdmin.28')}{' '}{fmt(k.created_at)}
                </span>
                <button type="button" className="ip-link-btn" disabled={busy} onClick={() => void act(() => revokeAgentKey(k.id))}>
                  {tx('screens.IfaAgentAdmin.29')}
                </button>
              </div>
            ))}
            {newKey ? (
              <div className="ip-find-sent">
                <Tag tone="warning">{tx('screens.IfaAgentAdmin.30')}</Tag>
                <code dir="ltr" className="ip-agent-key">{newKey}</code>
              </div>
            ) : (
              <Button variant="secondary" block disabled={busy} onClick={() => void act(async () => setNewKey(await createAgentKey('Mac')))}>
                {tx('screens.IfaAgentAdmin.31')}
              </Button>
            )}
          </details>
        </div>
      </Card>
    </section>
  );
}
const changeLabels: { key: 'added' | 'missing' | 'returned' | 'renamed'; label: string }[] = [
  { key: 'added', label: tx('screens.IfaAgentAdmin.32') },
  { key: 'missing', label: tx('screens.IfaAgentAdmin.33') },
  { key: 'returned', label: tx('screens.IfaAgentAdmin.34') },
  { key: 'renamed', label: tx('screens.IfaAgentAdmin.35') },
];

export function RosterCheck({ r }: { r: RosterSyncResult }) {
  if (!r.ok) {
    return (
      <div className="ip-roster-check">
        <Tag tone="live" icon="shield">{tx('screens.IfaAgentAdmin.36')}</Tag>
        <p dir="auto">{r.error}</p>
      </div>
    );
  }
  const s = r.summary;
  const none = s && s.added + s.missing + s.returned + s.renamed === 0;
  return (
    <div className="ip-roster-check">
      <Tag tone="neutral" icon="check">{tx('screens.IfaAgentAdmin.37')}</Tag>
      <p>
        {s?.players_in_payload}{' '}{tx('screens.IfaAgentAdmin.38')}{' '}{s?.active_before}{' '}{tx('screens.IfaAgentAdmin.39')}
        {none && tx('screens.IfaAgentAdmin.40')}
      </p>
      {changeLabels.map(({ key, label }) => {
        const rows: RosterChangeRow[] = r[key] ?? [];
        if (rows.length === 0) return null;
        return (
          <div key={key}>
            <strong>
              {label}: {rows.length}
            </strong>
            <ul className="ip-change-list">
              {rows.map((x) => (
                <li key={x.ifa_player_id}>
                  {key === 'renamed' ? `${x.old} ← ${x.new}` : x.name} <span className="ip-muted" dir="ltr">#{x.ifa_player_id}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
