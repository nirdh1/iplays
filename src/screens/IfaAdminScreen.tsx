/**
 * #ifa — Super Admin: import IFA teams and rosters from saved pages, and see
 * every sync run (time, counts, errors). There is no live sync: the IFA site
 * blocks server requests, and we don't get around that.
 */
import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, SectionHeader, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  getSyncOverview,
  getSyncRuns,
  isPlatformAdmin,
  parseRosterHtml,
  saveIfaCoaches,
  syncIfaRoster,
  type ParsedRoster,
  type RosterSyncResult,
  type SyncedTeam,
  type SyncRun,
} from '../lib/ifaApi';
import { IfaGamesAdmin, PushControl } from './IfaGamesAdmin';
import { IfaAgentAdmin, RosterCheck } from './IfaAgentAdmin';
import '../theme/club.css';
import '../theme/coach.css';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const runStatus: Record<string, { label: string; tone: 'lime' | 'warning' | 'live' | 'neutral' }> = {
  ok: { label: tx('screens.IfaAdminScreen.0'), tone: 'lime' },
  partial: { label: tx('screens.IfaAdminScreen.1'), tone: 'warning' },
  failed: { label: tx('screens.IfaAdminScreen.2'), tone: 'live' },
  skipped: { label: tx('screens.IfaAdminScreen.3'), tone: 'neutral' },
  dry_run: { label: tx('screens.IfaAdminScreen.4'), tone: 'neutral' },
};

const fmt = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { dateStyle: 'short', timeStyle: 'short' });

export function IfaAdminScreen({ onBack }: { onBack: () => void }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [parsed, setParsed] = useState<ParsedRoster | null>(null);
  const [fileName, setFileName] = useState('');
  const [form, setForm] = useState({ teamId: '', seasonId: '', teamName: '' });
  const [check, setCheck] = useState<RosterSyncResult | null>(null);
  const [result, setResult] = useState<RosterSyncResult | null>(null);
  const [allowDrop, setAllowDrop] = useState(false);
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [teams, setTeams] = useState<SyncedTeam[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLog = useCallback(async () => {
    try {
      const [r, t] = await Promise.all([getSyncRuns(), getSyncOverview()]);
      setRuns(r);
      setTeams(t);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);

  useEffect(() => {
    void isPlatformAdmin().then((ok) => {
      setAllowed(ok);
      if (ok) void loadLog();
    });
  }, [loadLog]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setResult(null);
    setCheck(null);
    setAllowDrop(false);
    setError(null);
    if (!file) return;
    setFileName(file.name);
    const p = parseRosterHtml(await file.text());
    setParsed(p);
    setForm({ teamId: p.teamId ? String(p.teamId) : '', seasonId: p.seasonId ? String(p.seasonId) : '', teamName: p.teamName ?? '' });
  }

  // dry run first, then apply the same payload; nothing is ever deleted
  async function runSync(apply: boolean) {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    try {
      const teamId = Number(form.teamId);
      const seasonId = Number(form.seasonId);
      const r = await syncIfaRoster(
        {
          teamId,
          seasonId,
          teamName: form.teamName.trim(),
          sourceUrl: `saved-page:${fileName} (https://www.football.org.il/team-details/?team_id=${teamId}&season_id=${seasonId})`,
          players: parsed.players,
          allowLargeDrop: allowDrop,
        },
        apply,
      );
      if (apply) {
        if (r.ok && parsed.coaches.length) await saveIfaCoaches(seasonId, teamId, parsed.coaches);
        setResult(r);
        setCheck(null);
      } else {
        setCheck(r);
        setResult(null);
      }
      await loadLog();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function editForm(next: typeof form) {
    setForm(next);
    setCheck(null);
  }

  const ready = parsed && parsed.players.length > 0 && /^\d+$/.test(form.teamId) && /^\d+$/.test(form.seasonId) && form.teamName.trim().length > 0;

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.IfaAdminScreen.5')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.IfaAdminScreen.6')}</h1>
        <span />
      </div>

      {allowed === null ? (
        <p className="ip-muted">{tx('screens.IfaAdminScreen.7')}</p>
      ) : !allowed ? (
        <EmptyState icon="shield" title={tx('screens.IfaAdminScreen.8')} text={tx('screens.IfaAdminScreen.9')} />
      ) : (
        <>
          <Card className="ip-find-sent">
            <Tag tone="warning" icon="clock">{tx('screens.IfaAdminScreen.10')}</Tag>
            <p>
              {tx('screens.IfaAdminScreen.11')}
            </p>
          </Card>

          <section>
            <SectionHeader title={tx('screens.IfaAdminScreen.12')} icon="plus" />
            <Card>
              <div className="ip-form">
                <Field label={tx('screens.IfaAdminScreen.13')}>
                  <input id="ifa-file" className="ip-input" type="file" accept=".html,.htm,text/html" onChange={(e) => void onFile(e)} />
                </Field>
                {parsed && (
                  <>
                    <div className="ip-field-row">
                      <Field label={tx('screens.IfaAdminScreen.14')}>
                        <input id="ifa-team" className="ip-input" dir="ltr" inputMode="numeric" value={form.teamId} onChange={(e) => editForm({ ...form, teamId: e.target.value.replace(/\D/g, '') })} />
                      </Field>
                      <Field label={tx('screens.IfaAdminScreen.15')}>
                        <input id="ifa-season" className="ip-input" dir="ltr" inputMode="numeric" value={form.seasonId} onChange={(e) => editForm({ ...form, seasonId: e.target.value.replace(/\D/g, '') })} />
                      </Field>
                    </div>
                    <Field label={tx('screens.IfaAdminScreen.16')}>
                      <input id="ifa-name" className="ip-input" value={form.teamName} onChange={(e) => editForm({ ...form, teamName: e.target.value.slice(0, 60) })} />
                    </Field>
                    <p className="ip-muted">
                      {tx('screens.IfaAdminScreen.17')}{' '}<strong>{parsed.players.length}</strong>{' '}{tx('screens.IfaAdminScreen.18')}{' '}{parsed.staffSkipped}{' '}{tx('screens.IfaAdminScreen.19')}
                    </p>
                    {parsed.problems.length > 0 && (
                      <ul className="ip-ifa-problems">
                        {parsed.problems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    )}
                    {parsed.players.length > 0 && (
                      <ol className="ip-ifa-names">
                        {parsed.players.map((p) => (
                          <li key={p.ifa_player_id}>
                            {p.name} <span className="ip-muted" dir="ltr">#{p.ifa_player_id}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <p className="ip-footnote">
                      {tx('screens.IfaAdminScreen.20')}
                    </p>
                    <Button variant="secondary" block disabled={!ready || busy} onClick={() => void runSync(false)}>
                      {busy && !check ? tx('screens.IfaAdminScreen.21') : tx('screens.IfaAdminScreen.22')}
                    </Button>
                    {check && <RosterCheck r={check} />}
                    {check && !check.ok && check.error?.startsWith('roster dropped') && (
                      <label className="ip-check">
                        <input type="checkbox" checked={allowDrop} onChange={(e) => { setAllowDrop(e.target.checked); setCheck(null); }} />
                        <span>{tx('screens.IfaAdminScreen.23')}</span>
                      </label>
                    )}
                    {check?.ok && (
                      <Button variant="primary" block disabled={busy} onClick={() => void runSync(true)}>
                        {busy ? tx('screens.IfaAdminScreen.24') : tx('screens.IfaAdminScreen.25')}
                      </Button>
                    )}
                  </>
                )}
                <Err error={error} />
                {result && (
                  <div className="ip-find-sent">
                    <Tag tone={result.errors?.length ? 'warning' : 'lime'} icon="check">
                      {result.errors?.length ? tx('screens.IfaAdminScreen.26') : tx('screens.IfaAdminScreen.27')}
                    </Tag>
                    <p>
                      {result.summary?.players_in_payload ?? 0}{' '}{tx('screens.IfaAdminScreen.28')}{' '}{result.summary?.added ?? 0}{' '}{tx('screens.IfaAdminScreen.29')}{' '}{result.summary?.missing ?? 0}{' '}{tx('screens.IfaAdminScreen.30')}{' '}{result.summary?.returned ?? 0}{' '}{tx('screens.IfaAdminScreen.31')}{' '}{result.summary?.renamed ?? 0}{' '}{tx('screens.IfaAdminScreen.32')}
                      {result.errors?.length ? tx('screens.IfaAdminScreen.33', { v0: result.errors.length }) : ''}
                    </p>
                  </div>
                )}
              </div>
            </Card>
          </section>

          <IfaAgentAdmin onChanged={() => void loadLog()} />
          <IfaGamesAdmin onImported={() => void loadLog()} />
          <PushControl />

          <section>
            <SectionHeader title={tx('screens.IfaAdminScreen.34')} icon="team" />
            {teams.length === 0 ? (
              <p className="ip-muted">{tx('screens.IfaAdminScreen.35')}</p>
            ) : (
              <Card padded={false}>
                {teams.map((t) => (
                  <a key={`${t.ifa_season_id}-${t.ifa_team_id}`} className="ip-club-row ip-dash-match" href={t.team_id ? `#t/${t.team_id}` : undefined}>
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">{t.name}</span>
                      <span className="ip-list-row-sub" dir="rtl">
                        {tx('screens.IfaAdminScreen.36')}{' '}{t.ifa_team_id}{' '}{tx('screens.IfaAdminScreen.37')}{' '}{t.ifa_season_id} · {t.players}{' '}{tx('screens.IfaAdminScreen.38')}{' '}{fmt(t.synced_at)}
                      </span>
                    </span>
                  </a>
                ))}
              </Card>
            )}
          </section>

          <section>
            <SectionHeader title={tx('screens.IfaAdminScreen.39')} icon="clock" />
            {runs.length === 0 ? (
              <p className="ip-muted">{tx('screens.IfaAdminScreen.40')}</p>
            ) : (
              <Card padded={false}>
                {runs.map((r) => (
                  <div key={r.id} className="ip-club-row">
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">
                        {r.kind === 'games' ? tx('screens.IfaAdminScreen.41') : tx('screens.IfaAdminScreen.42')}
                        {r.counts.ifa_team_id ? tx('screens.IfaAdminScreen.43', { v0: String(r.counts.ifa_team_id) }) : r.counts.ifa_league_id ? tx('screens.IfaAdminScreen.44', { v0: String(r.counts.ifa_league_id) }) : ''} · {fmt(r.created_at)}
                      </span>
                      <span className="ip-list-row-sub">
                        {r.kind === 'games'
                          ? tx('screens.IfaAdminScreen.45', { v0: String(r.counts.new ?? 0), v1: String(r.counts.changed ?? 0), v2: String(r.counts.queued ?? 0) })
                          : r.kind === 'roster'
                            ? tx('screens.IfaAdminScreen.46', { v0: String(r.counts.players_in_payload ?? 0), v1: String(r.counts.added ?? 0), v2: String(r.counts.missing ?? 0), v3: String(r.counts.returned ?? 0), v4: String(r.counts.renamed ?? 0) })
                            : tx('screens.IfaAdminScreen.47', { v0: String(r.counts.players_seen ?? 0), v1: String(r.counts.new_players ?? 0) })}
                        {r.errors.length > 0 && ` · ${r.errors.map((x) => x.error).join('; ')}`}
                      </span>
                    </span>
                    {(() => {
                      const st = runStatus[r.status ?? (r.errors.length ? 'partial' : 'ok')] ?? runStatus.ok;
                      return <Tag tone={st.tone}>{r.errors.length && st.tone !== 'live' ? tx('screens.IfaAdminScreen.48', { v0: st.label, v1: r.errors.length }) : st.label}</Tag>;
                    })()}
                  </div>
                ))}
              </Card>
            )}
          </section>
        </>
      )}
    </div>
  );
}
