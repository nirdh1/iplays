/**
 * Super Admin: IFA games from a saved page (team games or league games),
 * dry run first, then import; the push sending switch and queue health.
 * Nothing here talks to the IFA site.
 */
import { useEffect, useState, type ChangeEvent } from 'react';
import { Button, Card, SectionHeader, Segmented, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  getPushMode,
  getQueueStats,
  importIfaGames,
  parseGamesHtml,
  setPushMode,
  setTeamCategory,
  type GamesImportResult,
  type ParsedGames,
  type PushMode,
} from '../lib/ifaApi';
import { changeFieldLabel, TIME_TBD, VENUE_TBD } from '../lib/matchApi';
import { tx } from '../i18n';

const showDate = (ymd: string) => ymd.split('-').reverse().join('/');

export function IfaGamesAdmin({ onImported }: { onImported: () => void }) {
  const [gamesHtml, setGamesHtml] = useState<string | null>(null);
  const [leagueHtml, setLeagueHtml] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedGames | null>(null);
  const [dry, setDry] = useState<GamesImportResult | null>(null);
  const [done, setDone] = useState<GamesImportResult | null>(null);
  const [category, setCategory] = useState('');
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDry(null);
    setDone(null);
    const p = gamesHtml ? parseGamesHtml(gamesHtml, leagueHtml ?? undefined) : null;
    setParsed(p);
    // suggest the age group the league name states (e.g. "ליגת ילדים טרום ב' דן" -> "טרום ב׳"); the admin confirms
    // "טרום" first: in "ליגת ילדים טרום ב'" the age group is "טרום ב׳", not "ילדים ט"
    const name = p?.leagueName ?? '';
    const m = /(טרום [א-ת])['׳]/.exec(name) ?? /(ילדים [א-ת]|נערים [א-ת]|ילדות [א-ת]|נערות [א-ת])['׳]/.exec(name) ?? /(נוער)/.exec(name);
    if (m) setCategory(/\s[א-ת]$/.test(m[1]) ? tx('screens.IfaGamesAdmin.0', { v0: m[1] }) : m[1]);
  }, [gamesHtml, leagueHtml]);

  const read = (set: (s: string | null) => void) => async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    set(f ? await f.text() : null);
  };

  async function run(apply: boolean) {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    try {
      const r = await importIfaGames(parsed, apply);
      if (apply) {
        setDone(r);
        onImported();
      } else setDry(r);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory() {
    if (!parsed?.seasonId || !parsed.teamId) return;
    try {
      setLabel(await setTeamCategory(parsed.seasonId, parsed.teamId, category));
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  const ok = parsed && parsed.seasonId && parsed.games.length > 0;

  return (
    <section>
      <SectionHeader title={tx('screens.IfaGamesAdmin.1')} icon="calendar" />
      <Card>
        <div className="ip-form">
          <Field label={tx('screens.IfaGamesAdmin.2')}>
            <input id="ifa-games-file" className="ip-input" type="file" accept=".html,.htm,text/html" onChange={(e) => void read(setGamesHtml)(e)} />
          </Field>
          <Field label={tx('screens.IfaGamesAdmin.3')}>
            <input id="ifa-league-file" className="ip-input" type="file" accept=".html,.htm,text/html" onChange={(e) => void read(setLeagueHtml)(e)} />
          </Field>

          {parsed && (
            <>
              <p className="ip-muted">
                {parsed.teamId ? tx('screens.IfaGamesAdmin.4', { v0: parsed.teamId }) : tx('screens.IfaGamesAdmin.5')}{' '}{tx('screens.IfaGamesAdmin.6')}{' '}{parsed.seasonId ?? '?'}
                {parsed.leagueId ? tx('screens.IfaGamesAdmin.7', { v0: parsed.leagueId }) : ''}. <strong>{parsed.games.length}</strong>{' '}{tx('screens.IfaGamesAdmin.8')}{' '}{parsed.rows}{' '}{tx('screens.IfaGamesAdmin.9')}{' '}
                {parsed.games.filter((g) => g.ifa_game_id !== '-1').length}{' '}{tx('screens.IfaGamesAdmin.10')}{' '}
                {parsed.games.filter((g) => !g.time || g.time === '00:00').length}{' '}{tx('screens.IfaGamesAdmin.11')}{' '}{parsed.games.filter((g) => !g.venue).length}{' '}{tx('screens.IfaGamesAdmin.12')}{' '}
                {parsed.teamsInDropdown}{' '}{tx('screens.IfaGamesAdmin.13')}
              </p>
              {parsed.teamsInDropdown === 0 && <p className="ip-error">{tx('screens.IfaGamesAdmin.14')}</p>}
              {(parsed.unmatched.length > 0 || parsed.problems.length > 0) && (
                <ul className="ip-ifa-problems">
                  {parsed.unmatched.map((u) => (
                    <li key={`${u.date}${u.home}`}>
                      {tx('screens.IfaGamesAdmin.15')}{' '}{u.date} {u.home} - {u.away}{' '}{tx('screens.IfaGamesAdmin.16')}
                    </li>
                  ))}
                  {parsed.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {parsed.games.length > 0 && (
                <ol className="ip-ifa-games">
                  {parsed.games.map((g) => (
                    <li key={`${g.home_ifa_team_id}-${g.away_ifa_team_id}`}>
                      <strong>
                        {showDate(g.date)} · {!g.time || g.time === '00:00' ? TIME_TBD : g.time}
                      </strong>
                      <span>
                        {g.home_name} <small dir="ltr">({g.home_ifa_team_id})</small> – {g.away_name} <small dir="ltr">({g.away_ifa_team_id})</small>
                      </span>
                      <span className="ip-muted">
                        {g.venue || VENUE_TBD} · {g.ifa_game_id === '-1' ? tx('screens.IfaGamesAdmin.17') : tx('screens.IfaGamesAdmin.18', { v0: g.ifa_game_id })}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <div className="ip-btn-row">
                <Button variant="secondary" disabled={!ok || busy} onClick={() => void run(false)}>
                  {tx('screens.IfaGamesAdmin.19')}
                </Button>
                <Button variant="primary" disabled={!ok || !dry || busy || dry.errors.length > 0} onClick={() => void run(true)}>
                  {busy ? tx('screens.IfaGamesAdmin.20') : tx('screens.IfaGamesAdmin.21')}
                </Button>
              </div>
              {!dry && <p className="ip-footnote">{tx('screens.IfaGamesAdmin.22')}</p>}
            </>
          )}
          <Err error={error} />

          {(done ?? dry) && <ImportSummary r={(done ?? dry)!} />}

          {parsed?.teamId && parsed.seasonId && (
            <div className="ip-field-row">
              <Field label={tx('screens.IfaGamesAdmin.23', { v0: parsed.teamId })}>
                <input id="ifa-category" className="ip-input" value={category} onChange={(e) => setCategory(e.target.value.slice(0, 30))} />
              </Field>
              <Button variant="secondary" size="sm" disabled={!category.trim()} onClick={() => void saveCategory()}>
                {tx('screens.IfaGamesAdmin.24')}
              </Button>
            </div>
          )}
          {label && <Tag tone="lime" icon="check">{tx('screens.IfaGamesAdmin.25')}{' '}{label}</Tag>}
        </div>
      </Card>
    </section>
  );
}

function ImportSummary({ r }: { r: GamesImportResult }) {
  const updated = r.changes.filter((c) => c.change === 'updated');
  return (
    <div className="ip-find-sent">
      <Tag tone={r.errors.length ? 'warning' : 'lime'} icon="check">
        {r.applied ? tx('screens.IfaGamesAdmin.26') : tx('screens.IfaGamesAdmin.27')}
      </Tag>
      <p>
        {r.new}{' '}{tx('screens.IfaGamesAdmin.28')}{' '}{r.changed}{' '}{tx('screens.IfaGamesAdmin.29')}{' '}{r.unchanged}{' '}{tx('screens.IfaGamesAdmin.30')}
        {r.applied && tx('screens.IfaGamesAdmin.31', { v0: r.queued })}
        {r.not_in_payload.length > 0 && tx('screens.IfaGamesAdmin.32', { v0: r.not_in_payload.length })}
      </p>
      {updated.length > 0 && (
        <ul className="ip-change-list">
          {updated.map((c, i) => (
            <li key={`${c.pairing}-${i}`}>
              {c.pairing}: {c.fields?.map((f) => `${changeFieldLabel[f.field] ?? f.field} ${f.old ?? tx('screens.IfaGamesAdmin.33')} ← ${f.new ?? tx('screens.IfaGamesAdmin.33')}`).join(', ')}
              {c.notify ? tx('screens.IfaGamesAdmin.34') : ''}
            </li>
          ))}
        </ul>
      )}
      {r.errors.length > 0 && (
        <ul className="ip-ifa-problems">
          {r.errors.map((e, i) => (
            <li key={i}>
              {e.date ?? ''} {e.game}: {e.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Push sending switch: off (default), admins only (test), everyone. */
export function PushControl() {
  const [mode, setMode] = useState<PushMode | null>(null);
  const [stats, setStats] = useState<{ status: string; n: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getPushMode().then(setMode);
    void getQueueStats().then(setStats);
  }, []);

  async function change(m: PushMode) {
    setError(null);
    try {
      await setPushMode(m);
      setMode(m);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  const statusLabel: Record<string, string> = { pending: tx('screens.IfaGamesAdmin.35'), sending: tx('screens.IfaGamesAdmin.36'), sent: tx('screens.IfaGamesAdmin.37'), failed: tx('screens.IfaGamesAdmin.38'), skipped: tx('screens.IfaGamesAdmin.39') };
  return (
    <section>
      <SectionHeader title={tx('screens.IfaGamesAdmin.40')} icon="bell" />
      <Card>
        <div className="ip-form">
          {mode && (
            <Segmented
              label={tx('screens.IfaGamesAdmin.41')}
              value={mode}
              onChange={(m) => void change(m)}
              items={[
                { id: 'off', label: tx('screens.IfaGamesAdmin.42') },
                { id: 'admins', label: tx('screens.IfaGamesAdmin.43') },
                { id: 'all', label: tx('screens.IfaGamesAdmin.44') },
              ]}
            />
          )}
          <p className="ip-muted">
            {stats.length === 0 ? tx('screens.IfaGamesAdmin.45') : stats.map((s) => `${statusLabel[s.status] ?? s.status}: ${s.n}`).join(' · ')}
          </p>
          <p className="ip-footnote">{tx('screens.IfaGamesAdmin.46')}</p>
          <Err error={error} />
        </div>
      </Card>
    </section>
  );
}
