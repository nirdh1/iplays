/**
 * League table from real IFA results. Two forms:
 *  - LeagueHomeCard: on the home screen, the child's league, the team's place
 *    and the rows around it; "כל הטבלה" opens the full table in place.
 *  - LeagueTableSection: the full table on the team page.
 * Nothing shows for a team that is not linked to an IFA league, and a league
 * with no official result yet says so instead of showing a table of zeros.
 *
 * A table saved from a screenshot (ScreenshotUpdates.tsx) is shown beside the
 * computed one, always marked "מצילום מסך" with its date, and the rows where
 * it differs from the computed table are flagged. It never changes the
 * computed table. With no computed table, the screenshot table shows alone.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, SectionHeader, Segmented, Tag } from '../components/ui';
import { friendlyError } from '../lib/api';
import { getTeamLeagueTable, ifaTeamGamesUrl, ourRow, type LeagueRow, type LeagueTable } from '../lib/leagueApi';
import { compareSnapshot, deleteLeagueSnapshot, getLeagueSnapshot, nameSimilarity, type LeagueSnapshot } from '../lib/screenshotTables';
import { LeagueSnapshotSheet } from './ScreenshotUpdates';
import { IfaUpdateIcon } from '../components/IfaSteps';
import { FEDERATION } from '../lib/features';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const formLabel: Record<string, string> = { W: tx('screens.LeagueTable.0'), D: tx('screens.LeagueTable.1'), L: tx('screens.LeagueTable.2') };

export function useLeagueTable(teamId: string): LeagueTable | null | undefined {
  const [t, setT] = useState<LeagueTable | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setT(undefined);
    getTeamLeagueTable(teamId)
      .then((x) => alive && setT(x))
      .catch(() => alive && setT(null));
    return () => {
      alive = false;
    };
  }, [teamId]);
  return t;
}

export function useLeagueSnapshot(teamId: string): [LeagueSnapshot | null | undefined, () => void] {
  const [s, setS] = useState<LeagueSnapshot | null | undefined>(undefined);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    getLeagueSnapshot(teamId)
      .then((x) => alive && setS(x))
      .catch(() => alive && setS(null));
    return () => {
      alive = false;
    };
  }, [teamId, n]);
  return [s, useCallback(() => setN((x) => x + 1), [])];
}

const shortDate = (d: string) => new Date(d).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });

/** Snapshot rows with "is us" and "differs from the computed table". */
function snapRows(snap: LeagueSnapshot, computed: LeagueTable | null | undefined, ourName?: string) {
  const diff = compareSnapshot(snap.rows, computed?.has_results ? computed.rows : undefined);
  const usName = (computed && ourRow(computed)?.name) || ourName || '';
  let usIdx = diff.match.findIndex((m) => m?.is_us);
  if (usIdx < 0 && usName) {
    let best = 0.8;
    snap.rows.forEach((r, i) => {
      const sc = nameSimilarity(r.name, usName);
      if (sc > best) {
        best = sc;
        usIdx = i;
      }
    });
  }
  return { rows: snap.rows.map((r, i) => ({ r, us: i === usIdx, differs: diff.differs[i], c: diff.match[i] })), count: diff.count };
}

type SnapView = ReturnType<typeof snapRows>['rows'];

function SnapTable({ rows, full }: { rows: SnapView; full: boolean }) {
  const dash = (v: number | null) => (v == null ? '–' : v);
  return (
    <table className="ip-table ip-table--league">
      <thead>
        <tr>
          <th>#</th>
          <th>{tx('screens.LeagueTable.3')}</th>
          <th>{tx('screens.LeagueTable.4')}</th>
          {full && <th>{tx('screens.LeagueTable.5')}</th>}
          <th>{tx('screens.LeagueTable.6')}</th>
          <th>{tx('screens.LeagueTable.7')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ r, us, differs, c }, i) => {
          const gd = r.goals_for != null && r.goals_against != null ? r.goals_for - r.goals_against : null;
          return (
            <tr key={`${i}-${r.name}`} className={[us ? 'is-us' : '', differs ? 'is-differs' : ''].filter(Boolean).join(' ')}>
              <td>{r.pos}</td>
              <td>
                {r.name}
                {differs && c && (
                  <span className="ip-snap-diff" title={tx('screens.LeagueTable.8')}>
                    {' '}{tx('screens.LeagueTable.9')}{' '}{c.played}{' '}{tx('screens.LeagueTable.10')}{' '}{c.points}{' '}{tx('screens.LeagueTable.7')}
                  </span>
                )}
              </td>
              <td>{dash(r.played)}</td>
              {full && <td>{r.won != null && r.drawn != null && r.lost != null ? `${r.won}-${r.drawn}-${r.lost}` : '–'}</td>}
              <td dir="ltr">{gd == null ? '–' : gd > 0 ? `+${gd}` : gd}</td>
              <td>
                <strong>{dash(r.points)}</strong>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function snapLabel(s: LeagueSnapshot): string {
  const who = s.same_team ? (s.uploaded_by_name ? tx('screens.LeagueTable.11', { v0: s.uploaded_by_name }) : '') : s.from_team_name ? tx('screens.LeagueTable.12', { v0: s.from_team_name }) : '';
  return [tx('screens.LeagueTable.13'), tx('screens.LeagueTable.14', { v0: shortDate(s.taken_on) }), who].filter(Boolean).join(' · ');
}

function aroundSnap(rows: SnapView): SnapView {
  const i = rows.findIndex((x) => x.us);
  if (rows.length <= 5 || i < 0) return rows.slice(0, 5);
  const start = Math.max(0, Math.min(i - 2, rows.length - 5));
  return rows.slice(start, start + 5);
}

function updatedLabel(t: LeagueTable): string {
  const parts = [tx('screens.LeagueTable.15', { v0: t.games_counted })];
  if (t.games_awaiting_result > 0) parts.push(tx('screens.LeagueTable.16', { v0: t.games_awaiting_result }));
  if (t.last_result_at) parts.push(tx('screens.LeagueTable.17', { v0: new Date(t.last_result_at).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' }) }));
  return parts.join(' · ');
}

function Form({ form }: { form: string }) {
  if (!form) return null;
  return (
    <span className="ip-league-form" aria-label={tx('screens.LeagueTable.18')}>
      {form.split('').map((r, i) => (
        <span key={i} className={`ip-league-form-dot is-${r}`}>
          {formLabel[r]}
        </span>
      ))}
    </span>
  );
}

function Table({ rows, full }: { rows: LeagueRow[]; full: boolean }) {
  return (
    <table className="ip-table ip-table--league">
      <thead>
        <tr>
          <th>#</th>
          <th>{tx('screens.LeagueTable.3')}</th>
          <th>{tx('screens.LeagueTable.4')}</th>
          {full && <th>{tx('screens.LeagueTable.5')}</th>}
          <th>{tx('screens.LeagueTable.6')}</th>
          <th>{tx('screens.LeagueTable.7')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.ifa_team_id} className={r.is_us ? 'is-us' : ''}>
            <td>{r.pos}</td>
            <td>{r.name}</td>
            <td>{r.played}</td>
            {full && <td>{`${r.won}-${r.drawn}-${r.lost}`}</td>}
            <td dir="ltr">{r.goal_diff > 0 ? `+${r.goal_diff}` : r.goal_diff}</td>
            <td>
              <strong>{r.points}</strong>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Up to five rows around our team (or the top five). */
function around(rows: LeagueRow[]): LeagueRow[] {
  const i = rows.findIndex((r) => r.is_us);
  if (rows.length <= 5 || i < 0) return rows.slice(0, 5);
  const start = Math.max(0, Math.min(i - 2, rows.length - 5));
  return rows.slice(start, start + 5);
}

function LeagueHomeCardImpl({ teamId, teamName, ourName }: { teamId: string; teamName?: string; ourName?: string }) {
  const t = useLeagueTable(teamId);
  const [snap] = useLeagueSnapshot(teamId);
  const [open, setOpen] = useState(false);
  if (t === undefined || snap === undefined) return null;
  // no table from results: a screenshot table, when there is one, marked as such
  if (!t?.has_results && snap) {
    const v = snapRows(snap, t, ourName);
    const us = v.rows.find((x) => x.us);
    return (
      <section>
        <SectionHeader
          title={snap.league_name || t?.league_name || tx('screens.LeagueTable.19')}
          icon="trophy"
          action={v.rows.length > 5 ? (open ? tx('screens.LeagueTable.20') : tx('screens.LeagueTable.21')) : undefined}
          onAction={() => setOpen((o) => !o)}
        />
        <Card padded={false}>
          {us && (
            <div className="ip-league-us">
              <strong className="ip-league-pos">{us.r.pos}</strong>
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">
                  {tx('screens.LeagueTable.22')}{' '}{us.r.pos}{' '}{tx('screens.LeagueTable.23')}{' '}{v.rows.length}
                  {teamName ? ` · ${teamName}` : ''}
                </span>
                <span className="ip-list-row-sub">{us.r.points ?? '–'}{' '}{tx('screens.LeagueTable.24')}</span>
              </span>
            </div>
          )}
          <SnapTable rows={open ? v.rows : aroundSnap(v.rows)} full={false} />
          <p className="ip-muted ip-league-note">
            <Tag tone="warning">{tx('screens.LeagueTable.13')}</Tag> {snapLabel(snap).replace(`${tx('screens.LeagueTable.13')} · `, '')}{tx('screens.LeagueTable.25')}
          </p>
        </Card>
      </section>
    );
  }
  if (!t) return null;
  const us = ourRow(t);
  const title = t.league_name || tx('screens.LeagueTable.19');
  return (
    <section>
      <SectionHeader title={title} icon="trophy" action={t.has_results && t.rows.length > 5 ? (open ? tx('screens.LeagueTable.20') : tx('screens.LeagueTable.21')) : undefined} onAction={() => setOpen((o) => !o)} />
      <Card padded={false}>
        {!t.has_results ? (
          <p className="ip-muted ip-league-empty">{tx('screens.LeagueTable.26')}{teamName ? tx('screens.LeagueTable.27', { v0: teamName }) : ''}{tx('screens.LeagueTable.28')}</p>
        ) : (
          <>
            {us && (
              <div className="ip-league-us">
                <strong className="ip-league-pos">{us.pos}</strong>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {tx('screens.LeagueTable.22')}{' '}{us.pos}{' '}{tx('screens.LeagueTable.23')}{' '}{t.rows.length}
                    {teamName ? ` · ${teamName}` : ''}
                  </span>
                  <span className="ip-list-row-sub">
                    {us.points}{' '}{tx('screens.LeagueTable.29')}{' '}{us.won}{' '}{tx('screens.LeagueTable.30')}{' '}{us.drawn}{' '}{tx('screens.LeagueTable.31')}{' '}{us.lost}{' '}{tx('screens.LeagueTable.32')}
                  </span>
                </span>
                <Form form={us.form} />
              </div>
            )}
            <Table rows={open ? t.rows : around(t.rows)} full={false} />
            <p className="ip-muted ip-league-note">{updatedLabel(t)}</p>
          </>
        )}
      </Card>
    </section>
  );
}

function LeagueTableSectionImpl({ teamId, ourName, allowUpload = false }: { teamId: string; ourName?: string; allowUpload?: boolean }) {
  const t = useLeagueTable(teamId);
  const [snap, reloadSnap] = useLeagueSnapshot(teamId);
  const [view, setView] = useState<'results' | 'snap'>('results');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (t === undefined || snap === undefined) return null;
  if (!t && !snap && !allowUpload) return null;

  const hasComputed = !!t?.has_results;
  const showSnap = !!snap && (!hasComputed || view === 'snap');
  const v = snap ? snapRows(snap, t, ourName) : null;
  const title = snap?.league_name || t?.league_name;

  async function removeSnap() {
    if (!snap || !window.confirm(tx('screens.LeagueTable.33'))) return;
    try {
      await deleteLeagueSnapshot(snap.id);
      setView('results');
      reloadSnap();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <section>
      <SectionHeader
        title={title ? tx('screens.LeagueTable.34', { v0: title }) : tx('screens.LeagueTable.19')}
        icon="trophy"
        extra={allowUpload ? <IfaUpdateIcon label={tx('screens.LeagueTable.35')} onClick={() => setUploading(true)} /> : undefined}
      />
      {hasComputed && snap && (
        <Segmented<'results' | 'snap'>
          label={tx('screens.LeagueTable.36')}
          items={[
            { id: 'results', label: tx('screens.LeagueTable.37') },
            { id: 'snap', label: tx('screens.LeagueTable.38', { v0: shortDate(snap.taken_on) }) },
          ]}
          value={view}
          onChange={setView}
        />
      )}
      <Card padded={false}>
        {showSnap && snap && v ? (
          <>
            <SnapTable rows={v.rows} full />
            <p className="ip-muted ip-league-note">
              <Tag tone="warning">{tx('screens.LeagueTable.13')}</Tag> {snapLabel(snap).replace(`${tx('screens.LeagueTable.13')} · `, '')}{tx('screens.LeagueTable.39')}
              {hasComputed &&
                (v.count > 0
                  ? tx('screens.LeagueTable.40', { v0: v.count })
                  : tx('screens.LeagueTable.41'))}
            </p>
          </>
        ) : !t ? (
          <p className="ip-muted ip-league-empty">{tx('screens.LeagueTable.42')}</p>
        ) : !t.has_results ? (
          <p className="ip-muted ip-league-empty">{tx('screens.LeagueTable.43')}{allowUpload ? tx('screens.LeagueTable.44') : ''}</p>
        ) : (
          <>
            <Table rows={t.rows} full />
            <p className="ip-muted ip-league-note">
              {updatedLabel(t)}{tx('screens.LeagueTable.45')}
            </p>
          </>
        )}
      </Card>
      {error && <p className="ip-error" role="alert">{error}</p>}
      {showSnap && snap?.can_delete && (
        <div className="ip-btn-row">
          <Button variant="ghost" size="sm" icon="close" onClick={() => void removeSnap()}>
            {tx('screens.LeagueTable.46')}
          </Button>
        </div>
      )}
      {!showSnap && t?.has_results && ourRow(t) && (
        <div className="ip-btn-row">
          <Tag tone="lime">{tx('screens.LeagueTable.22')}{' '}{ourRow(t)!.pos}</Tag>
          <Form form={ourRow(t)!.form} />
        </div>
      )}
      {allowUpload && (
        <LeagueSnapshotSheet
          open={uploading}
          teamId={teamId}
          computed={t?.has_results ? t.rows : undefined}
          onClose={() => setUploading(false)}
          onSaved={() => {
            reloadSnap();
            setView('snap');
          }}
        />
      )}
    </section>
  );
}

/**
 * A link to the team's games page on the IFA site, for teams linked to an IFA
 * team. The IFA site is the source for game times and venues; the app does not
 * copy rounds from it every week. Nothing shows for a team with no IFA link.
 */
function IfaTeamGamesLinkImpl({ teamId, className }: { teamId: string; className?: string }) {
  const t = useLeagueTable(teamId);
  if (!t?.our_ifa_team_id) return null;
  return (
    <a className={className ?? 'ip-ifa-link'} href={ifaTeamGamesUrl(t.our_ifa_team_id, t.ifa_season_id)} target="_blank" rel="noopener noreferrer">
      {tx('screens.LeagueTable.47')}
    </a>
  );
}


/** Hidden while FEDERATION is off (see lib/features). */
export function LeagueHomeCard(props: Parameters<typeof LeagueHomeCardImpl>[0]) {
  return FEDERATION ? <LeagueHomeCardImpl {...props} /> : null;
}

/** Hidden while FEDERATION is off (see lib/features). */
export function LeagueTableSection(props: Parameters<typeof LeagueTableSectionImpl>[0]) {
  return FEDERATION ? <LeagueTableSectionImpl {...props} /> : null;
}

/** Hidden while FEDERATION is off (see lib/features). */
export function IfaTeamGamesLink(props: Parameters<typeof IfaTeamGamesLinkImpl>[0]) {
  return FEDERATION ? <IfaTeamGamesLinkImpl {...props} /> : null;
}
