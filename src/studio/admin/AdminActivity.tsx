import { useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { supabase } from '../../lib/supabase';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

/**
 * Platform admin: who is behind each "פעילות" tile of the overview
 * (#studio/admin/activity/<kind>/<days>). Data: studio_admin_activity_list()
 * (supabase/migrations/20261220100000_studio_admin_activity_list.sql), same definitions as the tiles.
 * No money: each coach's books stay his own.
 */
export type ActivityKind = 'online' | 'today' | 'week' | 'month' | 'coaches_week' | 'teaching';

const kinds: Record<ActivityKind, { title: string; explain: (p: string) => string; coaches?: boolean }> = {
  online: { title: tx('studio.admin.AdminActivity.0'), explain: () => tx('studio.admin.AdminActivity.1') },
  today: { title: tx('studio.admin.AdminActivity.2'), explain: () => tx('studio.admin.AdminActivity.3') },
  week: { title: tx('studio.admin.AdminActivity.4'), explain: () => tx('studio.admin.AdminActivity.5') },
  month: { title: tx('studio.admin.AdminActivity.6'), explain: () => tx('studio.admin.AdminActivity.7') },
  coaches_week: { title: tx('studio.admin.AdminActivity.8'), explain: () => tx('studio.admin.AdminActivity.9'), coaches: true },
  teaching: { title: tx('studio.admin.AdminActivity.10'), explain: (p) => tx('studio.admin.AdminActivity.11', { v0: p }), coaches: true },
};

export const activityHref = (kind: ActivityKind, days: number) => `#studio/admin/activity/${kind}/${days}`;

type UserRow = { id: string; name: string; email: string | null; created_at: string; last_seen: string | null; active_days: number; is_coach: boolean; kids: number; is_player: boolean };
type CoachRow = { business_id: string; business: string; owner_id: string; owner: string; email: string | null; last_seen: string | null; active_days_7d: number; trainees: number; sessions_period: number; last_session: string | null };
type Result = { kind: ActivityKind; total: number; users?: UserRow[]; coaches?: CoachRow[] };

const n = (x: number) => x.toLocaleString(intlLocale());
const periodText = (days: number) => (days === 7 ? tx('studio.admin.AdminActivity.12') : days === 90 ? tx('studio.admin.AdminActivity.13') : tx('studio.admin.AdminActivity.14'));
const windowDays: Partial<Record<ActivityKind, number>> = { week: 7, month: 30 };

export function ActivityList({ kind: raw, days }: { kind: string; days: number }) {
  const kind = (raw in kinds ? raw : null) as ActivityKind | null;
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!supabase || !kind) return;
    let live = true;
    setRes(null);
    setError('');
    void supabase.rpc('studio_admin_activity_list', { p_kind: kind, p_days: days }).then(({ data, error: e }) => {
      if (!live) return;
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? tx('studio.admin.AdminActivity.15') : tx('studio.admin.AdminActivity.16'));
      else setRes(data as Result);
    });
    return () => {
      live = false;
    };
  }, [kind, days]);

  if (!kind) return <Empty>{tx('studio.admin.AdminActivity.17')}</Empty>;
  const k = kinds[kind];
  const needle = q.trim().toLowerCase();
  const users = (res?.users ?? []).filter((u) => !needle || `${u.name} ${u.email ?? ''}`.toLowerCase().includes(needle));
  const coaches = (res?.coaches ?? []).filter((c) => !needle || `${c.business} ${c.owner} ${c.email ?? ''}`.toLowerCase().includes(needle));
  const shown = k.coaches ? (res?.coaches?.length ?? 0) : (res?.users?.length ?? 0);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <a href="#studio/admin/overview" className="st-k" style={{ fontWeight: 700 }}>{tx('studio.admin.AdminActivity.18')}</a>
      <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
        <span style={{ color: '#e6deff' }}>{k.title}</span>
        <b className="st-num" style={{ fontSize: 40, lineHeight: 1 }}><bdi dir="ltr">{res ? n(res.total) : '…'}</bdi></b>
        <span className="st-k" style={{ color: '#e6deff' }}>{k.explain(periodText(days))}</span>
      </section>
      <ErrorLine text={error} />
      {!res ? (!error && <Loading />) : res.total === 0 ? (
        <Empty>{tx('studio.admin.AdminActivity.19')}</Empty>
      ) : (
        <>
          {res.total > 8 && (
            <div className="st-form"><input type="search" style={{ width: '100%' }} placeholder={tx('studio.admin.AdminActivity.20')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('studio.admin.AdminActivity.21')} /></div>
          )}
          <section className="st-card">
            {k.coaches ? (
              coaches.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminActivity.22')}</span> : coaches.map((c) => (
                <a key={c.business_id} href={`#studio/admin/coach/${c.business_id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
                  <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <b>{c.business}</b>
                    <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{[c.owner, c.email].filter(Boolean).join(' · ')}</span>
                    <span className="st-k">
                      {tx('studio.admin.AdminActivity.23')}{' '}{c.last_seen ? agoText(c.last_seen) : tx('studio.admin.AdminActivity.24')}
                      {c.last_session ? tx('studio.admin.AdminActivity.25', { v0: dateText(c.last_session) }) : ''}
                      {kind === 'coaches_week' ? tx('studio.admin.AdminActivity.26', { v0: c.active_days_7d, v1: c.active_days_7d === 1 ? tx('studio.admin.AdminActivity.46') : tx('studio.admin.AdminActivity.47') }) : ''}
                    </span>
                  </span>
                  <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
                    <b className="st-num" style={{ fontSize: 22 }}>{c.trainees}</b><small className="st-mut">{tx('studio.admin.AdminActivity.27')}</small>
                  </span>
                  <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
                    <b className="st-num" style={{ fontSize: 22 }}>{c.sessions_period}</b><small className="st-mut">{tx('studio.admin.AdminActivity.28')}{periodText(days)}</small>
                  </span>
                </a>
              ))
            ) : (
              users.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminActivity.22')}</span> : users.map((u) => (
                <a key={u.id} href={`#studio/admin/user/${u.id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
                  <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <b>{u.name || u.email || tx('studio.admin.AdminActivity.29')}</b>
                    {u.name && u.email && <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{u.email}</span>}
                    <span className="st-k">
                      {tx('studio.admin.AdminActivity.23')}{' '}{u.last_seen ? agoText(u.last_seen) : tx('studio.admin.AdminActivity.30')}{' '}{tx('studio.admin.AdminActivity.31')}{' '}{dateText(u.created_at)}
                      {windowDays[kind] ? tx('studio.admin.AdminActivity.32', { v0: u.active_days, v1: u.active_days === 1 ? tx('studio.admin.AdminActivity.46') : tx('studio.admin.AdminActivity.47'), v2: windowDays[kind] }) : ''}
                    </span>
                  </span>
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end', maxWidth: 140 }}>
                    {u.is_coach && <span className="st-tag gold">{tx('studio.admin.AdminActivity.33')}</span>}
                    {u.kids > 0 && <span className="st-tag sky">{u.kids === 1 ? tx('studio.admin.AdminActivity.34') : tx('studio.admin.AdminActivity.35', { v0: u.kids })}</span>}
                    {u.is_player && <span className="st-tag vio">{tx('studio.admin.AdminActivity.36')}</span>}
                    {!u.is_coach && !u.kids && !u.is_player && <span className="st-tag muted">{tx('studio.admin.AdminActivity.37')}</span>}
                  </span>
                </a>
              ))
            )}
          </section>
          {res.total > shown && <span className="st-k">{tx('studio.admin.AdminActivity.38')}{' '}{n(shown)}{' '}{tx('studio.admin.AdminActivity.39')}{' '}{n(res.total)}{tx('studio.admin.AdminActivity.40')}</span>}
        </>
      )}
    </div>
  );
}

function dateText(s: string) {
  return new Date(s).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
}
function agoText(s: string) {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return tx('studio.admin.AdminActivity.41');
  if (min < 60) return tx('studio.admin.AdminActivity.42', { v0: min });
  const h = Math.round(min / 60);
  if (h < 24) return tx('studio.admin.AdminActivity.43', { v0: h });
  const days = Math.round(h / 24);
  return days === 1 ? tx('studio.admin.AdminActivity.44') : tx('studio.admin.AdminActivity.45', { v0: days });
}
