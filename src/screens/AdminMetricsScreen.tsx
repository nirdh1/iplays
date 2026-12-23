/**
 * #adminmetrics — Super Admin growth metrics: who signed in, linked clubs,
 * players vs. parents (IFA-imported players kept apart from players linked to
 * a real family), day-over-day / week-over-week growth, activity, retention,
 * invite funnel, feature use, and users linked to more than one child.
 * Server side: supabase/migrations/20261103700000_admin_growth_metrics.sql
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { Card, EmptyState, ProgressBar, SectionHeader, Segmented, StatTile, Tag } from '../components/ui';
import { TrendChart } from '../components/TrendChart';
import { friendlyError } from '../lib/api';
import { isMissing } from '../lib/coachApi';
import { isPlatformAdmin } from '../lib/ifaApi';
import { getGrowthMetrics, getMultiChildUsers, pct, pctChange, type DailyPoint, type GrowthMetrics, type MultiChildUser } from '../lib/adminMetrics';
import '../theme/adminMetrics.css';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

type Tab = 'overview' | 'growth' | 'users' | 'clubs' | 'multi';
const tabs: { id: Tab; label: string }[] = [
  { id: 'overview', label: tx('screens.AdminMetricsScreen.0') },
  { id: 'growth', label: tx('screens.AdminMetricsScreen.1') },
  { id: 'users', label: tx('screens.AdminMetricsScreen.2') },
  { id: 'clubs', label: tx('screens.AdminMetricsScreen.3') },
  { id: 'multi', label: tx('screens.AdminMetricsScreen.4') },
];

const nf = { format: (v: number) => new Intl.NumberFormat(intlLocale()).format(v) };
const n = (v: number | null | undefined) => (v == null ? '—' : nf.format(v));
const pctText = (v: number | null) => (v == null ? '—' : `${v}%`);

function Delta({ value }: { value: number | null }) {
  if (value == null) return <span className="ip-gm-delta ip-gm-delta--none">—</span>;
  const r = Math.round(value * 10) / 10;
  const cls = r > 0 ? 'ip-gm-delta--up' : r < 0 ? 'ip-gm-delta--down' : 'ip-gm-delta--none';
  return (
    <span className={`ip-gm-delta ${cls}`} dir="ltr">
      {r > 0 ? '+' : ''}
      {r}%
    </span>
  );
}

function when(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 2) return tx('screens.AdminMetricsScreen.5');
  if (mins < 60) return tx('screens.AdminMetricsScreen.6', { v0: mins });
  if (mins < 24 * 60) return tx('screens.AdminMetricsScreen.7', { v0: Math.round(mins / 60) });
  return d.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
}

const dayLabel = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;

/** Growth of a cumulative series between the last point and `back` days earlier. */
function growth(daily: DailyPoint[], key: 'users' | 'parents' | 'linked_players', back: number): number | null {
  if (daily.length <= back) return null;
  return pctChange(daily[daily.length - 1][key], daily[daily.length - 1 - back][key]);
}

function KpiRow({ label, value, sub, delta }: { label: string; value: ReactNode; sub?: ReactNode; delta?: ReactNode }) {
  return (
    <div className="ip-gm-kpi">
      <span className="ip-gm-kpi-text">
        <span className="ip-gm-kpi-label">{label}</span>
        {sub && <span className="ip-gm-kpi-sub">{sub}</span>}
      </span>
      <span className="ip-gm-kpi-value">
        {value}
        {delta}
      </span>
    </div>
  );
}

export function AdminMetricsScreen({ onBack }: { onBack: () => void }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [days, setDays] = useState<'14' | '30' | '90'>('30');
  const [m, setM] = useState<GrowthMetrics | null>(null);
  const [multi, setMulti] = useState<MultiChildUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notInstalled, setNotInstalled] = useState(false);

  useEffect(() => {
    void isPlatformAdmin().then(setAllowed);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    setError(null);
    getGrowthMetrics(Number(days))
      .then(setM)
      .catch((e) => (isMissing(e) ? setNotInstalled(true) : setError(friendlyError(e))));
  }, [allowed, days]);

  useEffect(() => {
    if (!allowed || tab !== 'multi' || multi) return;
    getMultiChildUsers()
      .then(setMulti)
      .catch((e) => (isMissing(e) ? setNotInstalled(true) : setError(friendlyError(e))));
  }, [allowed, tab, multi]);

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.AdminMetricsScreen.8')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.AdminMetricsScreen.9')}</h1>
        <span />
      </div>
      {allowed === null ? (
        <p className="ip-muted ip-pad">{tx('screens.AdminMetricsScreen.10')}</p>
      ) : !allowed ? (
        <Card>
          <EmptyState icon="shield" title={tx('screens.AdminMetricsScreen.11')} text={tx('screens.AdminMetricsScreen.12')} />
        </Card>
      ) : notInstalled ? (
        <Card>
          <EmptyState icon="grid" title={tx('screens.AdminMetricsScreen.13')} text={tx('screens.AdminMetricsScreen.14')} />
        </Card>
      ) : (
        <>
          <div className="ip-gm-tabs">
            <Segmented items={tabs} value={tab} onChange={setTab} label={tx('screens.AdminMetricsScreen.15')} />
          </div>
          {error && <p className="ip-error">{error}</p>}
          {!m ? (
            !error && <p className="ip-muted ip-pad">{tx('screens.AdminMetricsScreen.16')}</p>
          ) : tab === 'overview' ? (
            <Overview m={m} />
          ) : tab === 'growth' ? (
            <Growth m={m} days={days} setDays={setDays} />
          ) : tab === 'users' ? (
            <Users m={m} />
          ) : tab === 'clubs' ? (
            <Clubs m={m} />
          ) : (
            <Multi rows={multi} />
          )}
        </>
      )}
    </div>
  );
}

function Overview({ m }: { m: GrowthMetrics }) {
  const t = m.totals;
  const a = m.activity;
  const r = m.retention;
  const f = m.funnel;
  const features: { key: keyof GrowthMetrics['features']; label: string }[] = [
    { key: 'trainings', label: tx('screens.AdminMetricsScreen.17') },
    { key: 'absences', label: tx('screens.AdminMetricsScreen.18') },
    { key: 'rides', label: tx('screens.AdminMetricsScreen.19') },
    { key: 'contacts', label: tx('screens.AdminMetricsScreen.20') },
    { key: 'gallery', label: tx('screens.AdminMetricsScreen.21') },
    { key: 'self_stats', label: tx('screens.AdminMetricsScreen.22') },
    { key: 'feedback', label: tx('screens.AdminMetricsScreen.23') },
  ];
  const funnelMax = Math.max(f.signed_up, 1);
  return (
    <section className="ip-stack ip-stack--tight">
      <div className="ip-stats">
        <StatTile value={n(t.users)} label={tx('screens.AdminMetricsScreen.24')} accent />
        <StatTile value={n(t.parents)} label={tx('screens.AdminMetricsScreen.25')} />
        <StatTile value={n(a.online_now)} label={tx('screens.AdminMetricsScreen.26')} />
      </div>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.1')} icon="bolt" />
        <KpiRow label={tx('screens.AdminMetricsScreen.27')} value={n(t.users)} sub={tx('screens.AdminMetricsScreen.28')} delta={<Deltas daily={m.daily} k="users" />} />
        <KpiRow label={tx('screens.AdminMetricsScreen.29')} value={n(t.parents)} sub={tx('screens.AdminMetricsScreen.28')} delta={<Deltas daily={m.daily} k="parents" />} />
        <KpiRow label={tx('screens.AdminMetricsScreen.30')} value={n(t.players_linked)} sub={tx('screens.AdminMetricsScreen.28')} delta={<Deltas daily={m.daily} k="linked_players" />} />
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.31')} icon="team" />
        <div className="ip-stats ip-stats--compact">
          <StatTile value={n(t.players_imported)} label={tx('screens.AdminMetricsScreen.32')} />
          <StatTile value={n(t.players_imported_linked)} label={tx('screens.AdminMetricsScreen.33')} accent />
          <StatTile value={n(t.players_added_in_app)} label={tx('screens.AdminMetricsScreen.34')} />
          <StatTile value={n(t.self_players)} label={tx('screens.AdminMetricsScreen.35')} />
        </div>
        <div className="ip-gm-gap" />
        <ProgressBar
          label={tx('screens.AdminMetricsScreen.36')}
          value={pct(t.players_imported_linked, t.players_imported) ?? 0}
          display={pctText(pct(t.players_imported_linked, t.players_imported))}
        />
        <ProgressBar label={tx('screens.AdminMetricsScreen.37')} value={pct(t.players_linked, t.players) ?? 0} display={`${n(t.players_linked)} / ${n(t.players)}`} />
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.38')} icon="live" />
        <KpiRow label={tx('screens.AdminMetricsScreen.39')} value={n(a.dau)} sub={tx('screens.AdminMetricsScreen.40', { v0: n(a.dau_yesterday) })} delta={<Delta value={pctChange(a.dau, a.dau_yesterday)} />} />
        <KpiRow label={tx('screens.AdminMetricsScreen.41')} value={n(a.wau)} sub={tx('screens.AdminMetricsScreen.42', { v0: n(a.wau_prev) })} delta={<Delta value={pctChange(a.wau, a.wau_prev)} />} />
        <KpiRow label={tx('screens.AdminMetricsScreen.43')} value={n(a.mau)} />
        <KpiRow label={tx('screens.AdminMetricsScreen.44')} value={pctText(pct(a.dau, a.mau))} sub={tx('screens.AdminMetricsScreen.45')} />
        <KpiRow label={tx('screens.AdminMetricsScreen.46')} value={`${n(a.signed_in_today)} / ${n(a.signed_in_7d)}`} />
        {m.tracking_since && <p className="ip-footnote">{tx('screens.AdminMetricsScreen.47')}</p>}
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.48')} icon="grid" />
        <ProgressBar label={tx('screens.AdminMetricsScreen.49')} value={pct(t.teams_with_parent, t.teams) ?? 0} display={`${n(t.teams_with_parent)} / ${n(t.teams)}`} />
        <ProgressBar label={tx('screens.AdminMetricsScreen.50')} value={pct(t.teams_with_active_parent_7d, t.teams) ?? 0} display={`${n(t.teams_with_active_parent_7d)} / ${n(t.teams)}`} />
        <ProgressBar label={tx('screens.AdminMetricsScreen.51')} value={pct(t.teams_with_staff, t.teams) ?? 0} display={`${n(t.teams_with_staff)} / ${n(t.teams)}`} />
        <ProgressBar label={tx('screens.AdminMetricsScreen.52')} value={pct(t.clubs_with_admin, t.clubs) ?? 0} display={`${n(t.clubs_with_admin)} / ${n(t.clubs)}`} />
        <KpiRow label={tx('screens.AdminMetricsScreen.53')} value={n(t.clubs_verified)} />
        <KpiRow label={tx('screens.AdminMetricsScreen.54')} value={n(t.staff)} />
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.55', { v0: m.days })} icon="arrow" />
        {[
          { label: tx('screens.AdminMetricsScreen.56'), v: f.signed_up },
          { label: tx('screens.AdminMetricsScreen.57'), v: f.joined_team },
          { label: tx('screens.AdminMetricsScreen.58'), v: f.linked_child },
          { label: tx('screens.AdminMetricsScreen.59'), v: f.active_7d },
        ].map((s) => (
          <ProgressBar key={s.label} label={s.label} value={Math.round((s.v / funnelMax) * 100)} display={`${n(s.v)} · ${pctText(pct(s.v, f.signed_up))}`} />
        ))}
        <KpiRow label={tx('screens.AdminMetricsScreen.60')} value={n(f.team_invites_created)} />
        <KpiRow label={tx('screens.AdminMetricsScreen.61')} value={`${n(f.family_invites_created)} / ${n(f.family_invites_used)}`} />
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.62')} icon="undo" />
        <KpiRow label={tx('screens.AdminMetricsScreen.63')} value={pctText(pct(r.w1_returned, r.w1_cohort))} sub={tx('screens.AdminMetricsScreen.64', { v0: n(r.w1_returned), v1: n(r.w1_cohort) })} />
        <KpiRow label={tx('screens.AdminMetricsScreen.65')} value={pctText(pct(r.w4_returned, r.w4_cohort))} sub={tx('screens.AdminMetricsScreen.66', { v0: n(r.w4_returned), v1: n(r.w4_cohort) })} />
      </Card>

      <Card>
        <SectionHeader title={tx('screens.AdminMetricsScreen.67')} icon="star" />
        {features.map((x) => (
          <KpiRow key={x.key} label={x.label} value={m.features[x.key] == null ? <span className="ip-muted">{tx('screens.AdminMetricsScreen.68')}</span> : n(m.features[x.key])} />
        ))}
        <p className="ip-footnote">{tx('screens.AdminMetricsScreen.69')}</p>
      </Card>
    </section>
  );
}

function Deltas({ daily, k }: { daily: DailyPoint[]; k: 'users' | 'parents' | 'linked_players' }) {
  return (
    <span className="ip-gm-deltas">
      <Delta value={growth(daily, k, 1)} />
      <Delta value={growth(daily, k, 7)} />
    </span>
  );
}

function Growth({ m, days, setDays }: { m: GrowthMetrics; days: '14' | '30' | '90'; setDays: (d: '14' | '30' | '90') => void }) {
  const d = m.daily;
  const series = (k: keyof DailyPoint) => d.map((p) => ({ date: p.day, value: Number(p[k]) }));
  const rows = useMemo(() => [...d].reverse(), [d]);
  return (
    <section className="ip-stack ip-stack--tight">
      <Segmented
        items={[
          { id: '14', label: tx('screens.AdminMetricsScreen.70') },
          { id: '30', label: tx('screens.AdminMetricsScreen.71') },
          { id: '90', label: tx('screens.AdminMetricsScreen.72') },
        ]}
        value={days}
        onChange={setDays}
        label={tx('screens.AdminMetricsScreen.73')}
      />
      {d.length > 1 && (
        <>
          <Card>
            <TrendChart points={series('parents')} unit={tx('screens.AdminMetricsScreen.74')} label={tx('screens.AdminMetricsScreen.75')} />
          </Card>
          <Card>
            <TrendChart points={series('linked_players')} unit={tx('screens.AdminMetricsScreen.76')} label={tx('screens.AdminMetricsScreen.77')} />
          </Card>
          <Card>
            <TrendChart points={series('active')} unit={tx('screens.AdminMetricsScreen.27')} label={tx('screens.AdminMetricsScreen.78')} />
          </Card>
        </>
      )}
      <Card padded={false}>
        <div className="ip-gm-table-wrap">
          <table className="ip-table ip-gm-table">
            <thead>
              <tr>
                <th>{tx('screens.AdminMetricsScreen.79')}</th>
                <th>{tx('screens.AdminMetricsScreen.80')}</th>
                <th>{tx('screens.AdminMetricsScreen.81')}</th>
                <th>{tx('screens.AdminMetricsScreen.82')}</th>
                <th>{tx('screens.AdminMetricsScreen.83')}</th>
                <th>{tx('screens.AdminMetricsScreen.84')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p, i) => {
                const prev = rows[i + 1];
                return (
                  <tr key={p.day}>
                    <td>{dayLabel(p.day)}</td>
                    <td>{n(p.new_users)}</td>
                    <td>{n(p.new_parents)}</td>
                    <td>{prev ? <Delta value={pctChange(p.parents, prev.parents)} /> : '—'}</td>
                    <td>{n(p.new_linked_players)}</td>
                    <td>{n(p.active)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="ip-footnote">{tx('screens.AdminMetricsScreen.85')}</p>
    </section>
  );
}

function Users({ m }: { m: GrowthMetrics }) {
  if (!m.recent_users.length) return <Card><EmptyState icon="user" title={tx('screens.AdminMetricsScreen.86')} text={tx('screens.AdminMetricsScreen.87')} /></Card>;
  return (
    <section className="ip-stack ip-stack--tight">
      <p className="ip-muted">{tx('screens.AdminMetricsScreen.88')}</p>
      <Card padded={false}>
        {m.recent_users.map((u) => (
          <a key={u.id} className="ip-gm-row" href={`#studio/admin/user/${u.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className="ip-gm-row-text">
              <strong>{u.name || u.email || tx('screens.AdminMetricsScreen.89')}</strong>
              <span className="ip-muted">
                {u.name && u.email ? `${u.email} · ` : ''}{tx('screens.AdminMetricsScreen.90')}{' '}{when(u.created_at)}
              </span>
            </span>
            <span className="ip-gm-row-side">
              <span>{when(u.last_seen)}</span>
              <span className="ip-gm-tags">
                {u.is_staff && <Tag tone="navy">{tx('screens.AdminMetricsScreen.91')}</Tag>}
                {u.kids > 0 && <Tag tone="lime">{u.kids === 1 ? tx('screens.AdminMetricsScreen.92') : tx('screens.AdminMetricsScreen.93', { v0: u.kids })}</Tag>}
              </span>
            </span>
          </a>
        ))}
      </Card>
    </section>
  );
}

const clubStatus: Record<string, string> = { draft: tx('screens.AdminMetricsScreen.94'), pending_verification: tx('screens.AdminMetricsScreen.95'), verified: tx('screens.AdminMetricsScreen.96'), suspended: tx('screens.AdminMetricsScreen.97') };

function Clubs({ m }: { m: GrowthMetrics }) {
  return (
    <section className="ip-stack ip-stack--tight">
      <SectionHeader title={tx('screens.AdminMetricsScreen.98', { v0: m.clubs.length })} icon="shield" />
      {!m.clubs.length ? (
        <Card><EmptyState icon="shield" title={tx('screens.AdminMetricsScreen.99')} text={tx('screens.AdminMetricsScreen.100')} /></Card>
      ) : (
        <Card padded={false}>
          {m.clubs.map((c) => (
            <div key={c.id} className="ip-gm-row">
              <span className="ip-gm-row-text">
                <strong>{c.name}</strong>
                <span className="ip-muted">
                  {c.city ? `${c.city} · ` : ''}
                  {n(c.teams)}{' '}{tx('screens.AdminMetricsScreen.101')}{' '}{n(c.admins)}{' '}{tx('screens.AdminMetricsScreen.102')}
                </span>
              </span>
              <span className="ip-gm-row-side">
                <span>{n(c.parents)}{' '}{tx('screens.AdminMetricsScreen.74')}</span>
                <Tag tone={c.status === 'verified' ? 'lime' : 'neutral'}>{clubStatus[c.status] ?? c.status}</Tag>
              </span>
            </div>
          ))}
        </Card>
      )}
      <SectionHeader title={tx('screens.AdminMetricsScreen.103')} icon="trophy" />
      {!m.top_teams.length ? (
        <Card><EmptyState icon="team" title={tx('screens.AdminMetricsScreen.104')} text={tx('screens.AdminMetricsScreen.105')} /></Card>
      ) : (
        <Card padded={false}>
          {m.top_teams.map((t) => (
            <div key={t.id} className="ip-gm-row">
              <span className="ip-gm-row-text">
                <strong>{t.name}</strong>
                <span className="ip-muted">
                  {t.club ? `${t.club} · ` : ''}
                  {n(t.players_linked)}/{n(t.players)}{' '}{tx('screens.AdminMetricsScreen.106')}
                </span>
              </span>
              <span className="ip-gm-row-side">
                <span>{n(t.parents)}{' '}{tx('screens.AdminMetricsScreen.74')}</span>
                <span className="ip-muted">{n(t.active_7d)}{' '}{tx('screens.AdminMetricsScreen.107')}</span>
              </span>
            </div>
          ))}
        </Card>
      )}
    </section>
  );
}

const relationLabel = { parent: tx('screens.AdminMetricsScreen.108'), family: tx('screens.AdminMetricsScreen.109') } as const;

function Multi({ rows }: { rows: MultiChildUser[] | null }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!rows) return <p className="ip-muted ip-pad">{tx('screens.AdminMetricsScreen.10')}</p>;
  if (!rows.length) return <Card><EmptyState icon="family" title={tx('screens.AdminMetricsScreen.110')} text={tx('screens.AdminMetricsScreen.111')} /></Card>;
  return (
    <section className="ip-stack ip-stack--tight">
      <p className="ip-muted">{n(rows.length)}{' '}{tx('screens.AdminMetricsScreen.112')}</p>
      <Card padded={false}>
        {rows.map((u) => {
          const isOpen = open === u.user_id;
          return (
            <div key={u.user_id} className="ip-gm-multi">
              <button type="button" className="ip-gm-row ip-gm-row--btn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : u.user_id)}>
                <span className="ip-gm-row-text">
                  <strong>{u.name || u.email || tx('screens.AdminMetricsScreen.89')}</strong>
                  <span className="ip-muted">
                    {u.name && u.email ? `${u.email} · ` : ''}{tx('screens.AdminMetricsScreen.113')}{' '}{when(u.last_sign_in_at)}
                  </span>
                </span>
                <span className="ip-gm-row-side">
                  <Tag tone="blue">{u.kids_count}{' '}{tx('screens.AdminMetricsScreen.76')}</Tag>
                  <Icon name="chevronDown" size={16} className={isOpen ? 'ip-gm-rot' : ''} />
                </span>
              </button>
              {isOpen && (
                <ul className="ip-gm-kids">
                  {u.kids.map((k) => (
                    <li key={k.player_id}>
                      <span className="ip-gm-row-text">
                        <strong>
                          {k.name}
                          {k.birth_year ? ` · ${k.birth_year}` : ''}
                        </strong>
                        <span className="ip-muted">
                          {[k.team, k.club].filter(Boolean).join(' · ') || tx('screens.AdminMetricsScreen.114')}
                        </span>
                      </span>
                      <span className="ip-gm-tags">
                        <Tag tone={k.relation === 'parent' ? 'lime' : 'neutral'}>{k.kinship || relationLabel[k.relation]}</Tag>
                        {k.imported && <Tag tone="navy">{tx('screens.AdminMetricsScreen.115')}</Tag>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </Card>
      <p className="ip-footnote">{tx('screens.AdminMetricsScreen.116')}</p>
    </section>
  );
}
