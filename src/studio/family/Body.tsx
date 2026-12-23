import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import {
  addBody, BODY_FIELDS, bodyBmi, bodyMetrics, friendly, removeBody, setShareBody, traineeBody,
  type BodyKey, type BodyRow, type BodyView,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString(intlLocale());
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(intlLocale());
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/**
 * Body metrics the player (or the parent) fills in: weight, height and three girths, each a dated
 * row so the history stays. Private: a private coach sees them only while the family shares
 * them with that coach. BMI is a number only, never a category (these are children).
 */
export function BodyCard({ playerId, isSelf, firstName }: { playerId: string; isSelf: boolean; firstName: string }) {
  const [view, setView] = useState<BodyView | null | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const load = useCallback(() => { bodyMetrics(playerId).then(setView).catch(() => setView(null)); }, [playerId]);
  useEffect(load, [load]);

  if (view === undefined) return <section className="st-card"><Loading /></section>;
  if (view === null) return null; // not the player or a parent: nothing to show
  const rows = view.measurements;
  const bmi = bodyBmi(rows);
  const latest = (k: BodyKey) => {
    const withK = rows.filter((r) => r[k] != null);
    const last = withK[withK.length - 1];
    const prev = withK[withK.length - 2];
    return last ? { v: Number(last[k]), d: last.date, diff: prev ? Number(last[k]) - Number(prev[k]) : null, pts: withK.map((r) => Number(r[k])) } : null;
  };
  const history = [...rows].reverse();

  return (
    <section className="st-card" style={{ display: 'grid', gap: 12 }} aria-label={tx('studio.family.Body.0')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b className="grow" style={{ fontSize: 16 }}>{tx('studio.family.Body.0')}</b>
        {!adding && <button type="button" className="st-btn line" style={{ minHeight: 38 }} onClick={() => setAdding(true)}><Icon name="plus" size={16} />{' '}{tx('studio.family.Body.1')}</button>}
      </div>

      {adding && <AddBody playerId={playerId} last={rows[rows.length - 1]} onDone={(saved) => { setAdding(false); if (saved) load(); }} />}

      {rows.length === 0 && !adding ? (
        <span className="st-mut">{isSelf ? tx('studio.family.Body.2') : tx('studio.family.Body.3', { v0: firstName })}{' '}{tx('studio.family.Body.4')}</span>
      ) : rows.length > 0 && (
        <div className="st-body-grid">
          {BODY_FIELDS.map((f) => {
            const l = latest(f.key);
            return (
              <div key={f.key} className="st-body-cell">
                <small className="st-mut">{f.label}</small>
                {l ? (
                  <>
                    <b className="st-num"><bdi>{fmt(l.v)}</bdi> <small>{f.unit}</small></b>
                    {l.pts.length > 1 && <Spark pts={l.pts} label={f.label} />}
                    {l.diff != null && Math.abs(l.diff) >= 0.05 && (
                      <small className="st-mut"><bdi dir="ltr">{l.diff > 0 ? '+' : '−'}{fmt(Math.abs(l.diff))}</bdi>{' '}{tx('studio.family.Body.5')}</small>
                    )}
                  </>
                ) : <span className="st-mut">–</span>}
              </div>
            );
          })}
          <div className="st-body-cell">
            <small className="st-mut">BMI</small>
            {bmi != null ? <b className="st-num"><bdi>{fmt(bmi)}</bdi></b> : <span className="st-mut">–</span>}
            <small className="st-mut">{tx('studio.family.Body.6')}</small>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <span className="st-mut" style={{ fontSize: 13 }}>{tx('studio.family.Body.7')}</span>
          {(all ? history : history.slice(0, 3)).map((r) => <HistoryRow key={r.id} r={r} onRemoved={load} />)}
          {history.length > 3 && (
            <button type="button" className="st-btn plain" style={{ justifySelf: 'start', minHeight: 34 }} onClick={() => setAll((a) => !a)}>
              {all ? tx('studio.family.Body.8') : tx('studio.family.Body.9', { v0: history.length })}
            </button>
          )}
        </div>
      )}

      {view.coaches.length > 0 && (
        <div style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
          <span className="st-mut" style={{ fontSize: 13 }}>{tx('studio.family.Body.10')}</span>
          {view.coaches.map((c) => (
            <label key={c.business_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={c.share_body} style={{ width: 20, height: 20 }}
                onChange={(e) => {
                  const on = e.target.checked;
                  setView((v) => v && { ...v, coaches: v.coaches.map((x) => (x.business_id === c.business_id ? { ...x, share_body: on } : x)) });
                  void setShareBody(c.business_id, playerId, on).catch(() => undefined).finally(load);
                }} />
              {tx('studio.family.Body.11')}{' '}{c.business_name}
            </label>
          ))}
        </div>
      )}
      <small className="st-mut">
        {tx('studio.family.Body.12')}{' '}{isSelf ? tx('studio.family.Body.13') : tx('studio.family.Body.14', { v0: firstName })}
        {view.coaches.some((c) => c.share_body) ? tx('studio.family.Body.15') : ''}{tx('studio.family.Body.16')}
      </small>
    </section>
  );
}

function Spark({ pts, label }: { pts: number[]; label: string }) {
  const W = 90, H = 24, pad = 3;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const x = (i: number) => pad + (i / (pts.length - 1)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (H - pad * 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={tx('studio.family.Body.17', { v0: label, v1: pts.length })} style={{ direction: 'ltr' }}>
      <polyline fill="none" stroke="#a98bff" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r={3} fill="#ffc53d" />
    </svg>
  );
}

function HistoryRow({ r, onRemoved }: { r: BodyRow; onRemoved: () => void }) {
  const [ask, setAsk] = useState(false);
  const parts = BODY_FIELDS.filter((f) => r[f.key] != null).map((f) => `${f.label} ${fmt(Number(r[f.key]))}`);
  return (
    <div className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
        <b style={{ fontSize: 14 }}>{day(r.date)}</b>
        <span className="st-mut" style={{ fontSize: 13 }}>{parts.join(' · ')}{r.note ? ` · ${r.note}` : ''}</span>
      </span>
      {ask ? (
        <span style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="st-btn plain" style={{ minHeight: 34, color: 'var(--st-red)' }}
            onClick={async () => { await removeBody(r.id).catch(() => undefined); onRemoved(); }}>{tx('studio.family.Body.18')}</button>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={() => setAsk(false)}>{tx('studio.family.Body.19')}</button>
        </span>
      ) : (
        <button type="button" className="st-btn plain" style={{ minHeight: 34 }} aria-label={tx('studio.family.Body.20', { v0: day(r.date) })} onClick={() => setAsk(true)}>
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}

function AddBody({ playerId, last, onDone }: { playerId: string; last?: BodyRow; onDone: (saved: boolean) => void }) {
  const [on, setOn] = useState(today());
  const [vals, setVals] = useState<Partial<Record<BodyKey, string>>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const num = (s?: string) => (s == null || s.trim() === '' ? null : Number(s.replace(',', '.')));

  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      const out: Partial<Record<BodyKey, number>> = {};
      for (const f of BODY_FIELDS) {
        const n = num(vals[f.key]);
        if (n == null) continue;
        if (!Number.isFinite(n) || n < f.min || n > f.max) return setError(tx('studio.family.Body.21', { v0: f.label, v1: f.min, v2: f.max, v3: f.unit }));
        out[f.key] = Math.round(n * 10) / 10;
      }
      if (!Object.keys(out).length) return setError(tx('studio.family.Body.22'));
      if (!on || on > today()) return setError(tx('studio.family.Body.23'));
      setBusy(true);
      setError('');
      try {
        await addBody(playerId, on, out, note.trim());
        onDone(true);
      } catch (x) {
        setError(friendly(x));
      } finally {
        setBusy(false);
      }
    }}>
      <label>{tx('studio.family.Body.24')}<input type="date" value={on} max={today()} onChange={(e) => setOn(e.target.value)} /></label>
      <div className="st-grid2">
        {BODY_FIELDS.map((f) => (
          <label key={f.key}>{f.label} ({f.unit})
            <input inputMode="decimal" value={vals[f.key] ?? ''} placeholder={last?.[f.key] != null ? fmt(Number(last[f.key])) : ''}
              onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
          </label>
        ))}
      </div>
      <span className="st-mut" style={{ fontSize: 13 }}>{tx('studio.family.Body.25')}</span>
      <label>{tx('studio.family.Body.26')}<input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('studio.family.Body.27')} /></label>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.Body.28') : tx('studio.family.Body.29')}</button>
        <button type="button" className="st-btn plain" onClick={() => onDone(false)}>{tx('studio.family.Body.19')}</button>
      </div>
    </form>
  );
}

/** The private coach's read-only view: only while the family shares body metrics with this coach. */
export function CoachBodyCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [rows, setRows] = useState<BodyRow[] | null | undefined>(undefined);
  useEffect(() => { traineeBody(business, playerId).then(setRows).catch(() => setRows(null)); }, [business, playerId]);
  if (rows === undefined) return <section className="st-card"><Loading /></section>;
  const bmi = rows ? bodyBmi(rows) : null;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.family.Body.0')}>
      <h2 style={{ margin: 0 }}>{tx('studio.family.Body.0')}</h2>
      {rows === null ? (
        <span className="st-mut"><Icon name="lock" size={14} />{' '}{tx('studio.family.Body.30')}{' '}{firstName}{' '}{tx('studio.family.Body.31')}</span>
      ) : rows.length === 0 ? (
        <span className="st-mut">{tx('studio.family.Body.32')}</span>
      ) : (
        <>
          <div className="st-body-grid">
            {BODY_FIELDS.map((f) => {
              const withK = rows.filter((r) => r[f.key] != null);
              const last = withK[withK.length - 1];
              return (
                <div key={f.key} className="st-body-cell">
                  <small className="st-mut">{f.label}</small>
                  {last ? <><b className="st-num"><bdi>{fmt(Number(last[f.key]))}</bdi> <small>{f.unit}</small></b>
                    {withK.length > 1 && <Spark pts={withK.map((r) => Number(r[f.key]))} label={f.label} />}
                    <small className="st-mut">{day(last.date)}</small></> : <span className="st-mut">–</span>}
                </div>
              );
            })}
            <div className="st-body-cell"><small className="st-mut">BMI</small>{bmi != null ? <b className="st-num"><bdi>{fmt(bmi)}</bdi></b> : <span className="st-mut">–</span>}</div>
          </div>
          <small className="st-mut">{tx('studio.family.Body.33')}</small>
        </>
      )}
    </section>
  );
}
