import { useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { supabase } from '../../lib/supabase';

/**
 * Platform admin: who is behind each "פעילות" tile of the overview
 * (#studio/admin/activity/<kind>/<days>). Data: studio_admin_activity_list()
 * (supabase/migrations/20261220100000_studio_admin_activity_list.sql), same definitions as the tiles.
 * No money: each coach's books stay his own.
 */
export type ActivityKind = 'online' | 'today' | 'week' | 'month' | 'coaches_week' | 'teaching';

const kinds: Record<ActivityKind, { title: string; explain: (p: string) => string; coaches?: boolean }> = {
  online: { title: 'מחוברים עכשיו', explain: () => 'משתמשים שהאפליקציה פתוחה אצלם, פעילות ב-5 הדקות האחרונות.' },
  today: { title: 'פעילים היום', explain: () => 'משתמשים שנכנסו לאפליקציה היום (לפי שעון ישראל).' },
  week: { title: 'פעילים השבוע', explain: () => 'משתמשים שנכנסו לפחות פעם אחת ב-7 הימים האחרונים.' },
  month: { title: 'פעילים בחודש', explain: () => 'משתמשים שנכנסו לפחות פעם אחת ב-30 הימים האחרונים.' },
  coaches_week: { title: 'מאמנים פעילים השבוע', explain: () => 'מאמנים שנכנסו לאפליקציה ב-7 הימים האחרונים.', coaches: true },
  teaching: { title: 'מאמנים שהעבירו אימון', explain: (p) => `מאמנים שהיה להם לפחות אימון אחד שהתקיים ב-${p} האחרונים.`, coaches: true },
};

export const activityHref = (kind: ActivityKind, days: number) => `#studio/admin/activity/${kind}/${days}`;

type UserRow = { id: string; name: string; email: string | null; created_at: string; last_seen: string | null; active_days: number; is_coach: boolean; kids: number; is_player: boolean };
type CoachRow = { business_id: string; business: string; owner_id: string; owner: string; email: string | null; last_seen: string | null; active_days_7d: number; trainees: number; sessions_period: number; last_session: string | null };
type Result = { kind: ActivityKind; total: number; users?: UserRow[]; coaches?: CoachRow[] };

const n = (x: number) => x.toLocaleString('he-IL');
const periodText = (days: number) => (days === 7 ? '7 ימים' : days === 90 ? '3 חודשים' : '30 יום');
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
      if (e) setError(e.code === 'PGRST202' || e.code === '42883' ? 'קובץ ה-SQL של פירוט הפעילות עוד לא הורץ ב-Supabase.' : 'טעינת הפירוט נכשלה');
      else setRes(data as Result);
    });
    return () => {
      live = false;
    };
  }, [kind, days]);

  if (!kind) return <Empty>הפירוט הזה לא קיים.</Empty>;
  const k = kinds[kind];
  const needle = q.trim().toLowerCase();
  const users = (res?.users ?? []).filter((u) => !needle || `${u.name} ${u.email ?? ''}`.toLowerCase().includes(needle));
  const coaches = (res?.coaches ?? []).filter((c) => !needle || `${c.business} ${c.owner} ${c.email ?? ''}`.toLowerCase().includes(needle));
  const shown = k.coaches ? (res?.coaches?.length ?? 0) : (res?.users?.length ?? 0);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <a href="#studio/admin/overview" className="st-k" style={{ fontWeight: 700 }}>חזרה למבט על</a>
      <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
        <span style={{ color: '#e6deff' }}>{k.title}</span>
        <b className="st-num" style={{ fontSize: 40, lineHeight: 1 }}><bdi dir="ltr">{res ? n(res.total) : '…'}</bdi></b>
        <span className="st-k" style={{ color: '#e6deff' }}>{k.explain(periodText(days))}</span>
      </section>
      <ErrorLine text={error} />
      {!res ? (!error && <Loading />) : res.total === 0 ? (
        <Empty>אין כרגע אף אחד בריבוע הזה.</Empty>
      ) : (
        <>
          {res.total > 8 && (
            <div className="st-form"><input type="search" style={{ width: '100%' }} placeholder="חיפוש לפי שם או אימייל" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש ברשימה" /></div>
          )}
          <section className="st-card">
            {k.coaches ? (
              coaches.length === 0 ? <span className="st-mut">אין תוצאות</span> : coaches.map((c) => (
                <a key={c.business_id} href={`#studio/admin/coach/${c.business_id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
                  <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <b>{c.business}</b>
                    <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{[c.owner, c.email].filter(Boolean).join(' · ')}</span>
                    <span className="st-k">
                      נראה לאחרונה {c.last_seen ? agoText(c.last_seen) : 'אף פעם'}
                      {c.last_session ? ` · אימון אחרון ${dateText(c.last_session)}` : ''}
                      {kind === 'coaches_week' ? ` · נכנס ${c.active_days_7d} ${c.active_days_7d === 1 ? 'יום' : 'ימים'} השבוע` : ''}
                    </span>
                  </span>
                  <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
                    <b className="st-num" style={{ fontSize: 22 }}>{c.trainees}</b><small className="st-mut">מתאמנים</small>
                  </span>
                  <span style={{ display: 'grid', gap: 2, textAlign: 'center', minWidth: 56 }}>
                    <b className="st-num" style={{ fontSize: 22 }}>{c.sessions_period}</b><small className="st-mut">אימונים ב-{periodText(days)}</small>
                  </span>
                </a>
              ))
            ) : (
              users.length === 0 ? <span className="st-mut">אין תוצאות</span> : users.map((u) => (
                <a key={u.id} href={`#studio/admin/user/${u.id}`} className="st-row" style={{ alignItems: 'flex-start' }}>
                  <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <b>{u.name || u.email || 'ללא שם'}</b>
                    {u.name && u.email && <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{u.email}</span>}
                    <span className="st-k">
                      נראה לאחרונה {u.last_seen ? agoText(u.last_seen) : 'לא ידוע'} · נרשם {dateText(u.created_at)}
                      {windowDays[kind] ? ` · נכנס ${u.active_days} ${u.active_days === 1 ? 'יום' : 'ימים'} מתוך ${windowDays[kind]}` : ''}
                    </span>
                  </span>
                  <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end', maxWidth: 140 }}>
                    {u.is_coach && <span className="st-tag gold">מאמן</span>}
                    {u.kids > 0 && <span className="st-tag sky">{u.kids === 1 ? 'הורה' : `הורה ל-${u.kids}`}</span>}
                    {u.is_player && <span className="st-tag vio">שחקן</span>}
                    {!u.is_coach && !u.kids && !u.is_player && <span className="st-tag muted">בלי תפקיד</span>}
                  </span>
                </a>
              ))
            )}
          </section>
          {res.total > shown && <span className="st-k">מוצגים {n(shown)} מתוך {n(res.total)}, אלה שנראו לאחרונה.</span>}
        </>
      )}
    </div>
  );
}

function dateText(s: string) {
  return new Date(s).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit' });
}
function agoText(s: string) {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק׳`;
  const h = Math.round(min / 60);
  if (h < 24) return `לפני ${h} שע׳`;
  const days = Math.round(h / 24);
  return days === 1 ? 'אתמול' : `לפני ${days} ימים`;
}
