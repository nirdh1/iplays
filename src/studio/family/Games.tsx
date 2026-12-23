/**
 * The team's game schedule in the studio: load it from a screenshot, PDF, Excel or CSV (read on
 * the phone, free, no AI; the same reader as the team app), check every game, save the chosen
 * ones to the team schedule. Saved games show in the family calendar. The family can also let
 * each private coach see the child's game times (off until they turn it on).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { familyGameSetup, friendly, setShareGames, type GameSetup } from '../data';
import { getMatches } from '../../lib/matchApi';
import {
  ACCEPT, applyGameUpdates, changeLabel, importGames, markDuplicates, readScheduleFile, ScheduleReadError, type DraftGame,
} from '../../lib/scheduleImport';
import { tx } from '../../i18n';

export function GamesCard({ onChanged }: { onChanged: () => void }) {
  const [setup, setSetup] = useState<GameSetup | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => { familyGameSetup().then(setSetup).catch(() => setSetup({ teams: [], coaches: [] })); }, []);
  useEffect(load, [load]);
  if (!setup || (!setup.teams.length && !setup.coaches.length)) return null;
  const team = setup.teams.find((t) => t.team_id === open);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.family.Games.0')}</h2>
      {setup.teams.length === 0 ? (
        <span className="st-mut">{tx('studio.family.Games.1')}</span>
      ) : setup.teams.map((t) => (
        <div key={t.team_id} className="st-row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="grow" style={{ display: 'grid', minWidth: 150 }}>
            <b>{t.team_name}</b>
            <span className="st-mut">{t.first_names.join(', ')} · {t.games_ahead === 0 ? tx('studio.family.Games.2') : t.games_ahead === 1 ? tx('studio.family.Games.3') : tx('studio.family.Games.4', { v0: t.games_ahead })}</span>
          </span>
          <button type="button" className="st-btn line" style={{ minHeight: 36 }} aria-expanded={open === t.team_id}
            onClick={() => setOpen(open === t.team_id ? null : t.team_id)}>
            <Icon name="calendar" size={16} />{' '}{tx('studio.family.Games.5')}
          </button>
        </div>
      ))}
      {team && <ImportGames key={team.team_id} teamId={team.team_id} teamName={team.team_name} onClose={() => setOpen(null)} onSaved={() => { load(); onChanged(); }} />}
      {setup.coaches.length > 0 && (
        <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
          <b>{tx('studio.family.Games.6')}</b>
          {setup.coaches.map((c) => (
            <label key={c.business_id + c.player_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={c.share_games} style={{ width: 20, height: 20 }}
                onChange={(e) => {
                  const on = e.target.checked;
                  setSetup((s) => s && { ...s, coaches: s.coaches.map((x) => (x === c ? { ...x, share_games: on } : x)) });
                  void setShareGames(c.business_id, c.player_id, on).catch(() => undefined).finally(load);
                }} />
              {c.business_name}{' '}{tx('studio.family.Games.7')}{' '}{c.first_name}
            </label>
          ))}
          <small className="st-mut">{tx('studio.family.Games.8')}</small>
        </div>
      )}
    </section>
  );
}

function ImportGames({ teamId, teamName, onClose, onSaved }: { teamId: string; teamName: string; onClose: () => void; onSaved: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [games, setGames] = useState<DraftGame[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function pick(file: File | undefined) {
    if (!file) return;
    setGames(null);
    setError('');
    setDone('');
    setFileName(file.name);
    setBusy('reading');
    try {
      const [r, existing] = await Promise.all([readScheduleFile(file, teamName, setProgress), getMatches(teamId).catch(() => [])]);
      setGames(markDuplicates(r.games, existing));
      setWarning(r.warning);
      if (!r.games.length) setError(tx('studio.family.Games.9', { v0: teamName }));
    } catch (e) {
      setError(e instanceof ScheduleReadError ? e.message : friendly(e));
    } finally {
      setBusy('');
      setProgress('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const edit = (key: string, patch: Partial<DraftGame>) => setGames((gs) => gs?.map((g) => (g.key === key ? { ...g, ...patch } : g)) ?? null);
  const chosen = (games ?? []).filter((g) => !g.duplicate && g.include && g.opponent.trim() && g.date);
  const updates = (games ?? []).filter((g) => g.duplicate && g.update && g.changes?.length && g.date);

  async function save() {
    setBusy('saving');
    setError('');
    try {
      const u = updates.length ? await applyGameUpdates(updates) : { updated: 0, failed: 0 };
      const r = chosen.length ? await importGames(teamId, chosen) : { added: 0, skipped: 0 };
      setDone([
        r.added ? tx('studio.family.Games.10', { v0: r.added }) : '',
        u.updated ? tx('studio.family.Games.11', { v0: u.updated }) : '',
        r.skipped ? tx('studio.family.Games.12', { v0: r.skipped }) : '',
        u.failed ? tx('studio.family.Games.13', { v0: u.failed }) : '',
      ].filter(Boolean).join(' ') || tx('studio.family.Games.14'));
      setGames(null);
      onSaved();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="st-form" style={{ borderTop: '1px solid var(--st-line, rgba(255,255,255,.08))', paddingTop: 10 }}>
      <input ref={fileRef} type="file" accept={ACCEPT} hidden aria-label={tx('studio.family.Games.15')} onChange={(e) => void pick(e.target.files?.[0])} />
      {done && <span className="st-tag sky" role="status" style={{ justifySelf: 'start' }}><Icon name="check" size={14} /> {done}</span>}
      {!games && (
        <>
          <span className="st-mut">{tx('studio.family.Games.16')}</span>
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>
              {busy === 'reading' ? (progress || tx('studio.family.Games.17')) : done ? tx('studio.family.Games.18') : tx('studio.family.Games.19')}
            </button>
            <button type="button" className="st-btn plain" disabled={!!busy} onClick={onClose}>{tx('studio.family.Games.20')}</button>
          </div>
        </>
      )}
      {games && (
        <>
          <span className="st-mut">{tx('studio.family.Games.21')}{' '}{games.length}{' '}{tx('studio.family.Games.22')}{fileName ? tx('studio.family.Games.23', { v0: fileName }) : ''}{tx('studio.family.Games.24')}</span>
          {warning && <span className="st-mut">{warning}</span>}
          {games.map((g) => g.duplicate ? <KnownRow key={g.key} g={g} onChange={(p) => edit(g.key, p)} /> : <NewRow key={g.key} g={g} onChange={(p) => edit(g.key, p)} />)}
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={!!busy || chosen.length + updates.length === 0} onClick={() => void save()}>
              {busy === 'saving' ? tx('studio.family.Games.25') : saveLabel(chosen.length, updates.length)}
            </button>
            <button type="button" className="st-btn plain" disabled={!!busy} onClick={() => { setGames(null); setError(''); }}>{tx('studio.family.Games.26')}</button>
          </div>
        </>
      )}
      <ErrorLine text={error} />
    </div>
  );
}

function saveLabel(add: number, upd: number) {
  if (add && upd) return tx('studio.family.Games.27', { v0: add, v1: upd });
  if (upd) return upd === 1 ? tx('studio.family.Games.28') : tx('studio.family.Games.29', { v0: upd });
  if (!add) return tx('studio.family.Games.30');
  return add === 1 ? tx('studio.family.Games.31') : tx('studio.family.Games.32', { v0: add });
}

const dayLabel = (d: string) => d.split('-').reverse().slice(0, 2).map(Number).join('.');

function NewRow({ g, onChange }: { g: DraftGame; onChange: (p: Partial<DraftGame>) => void }) {
  return (
    <div className="st-row" style={{ display: 'grid', gap: 6, opacity: g.include ? 1 : 0.6 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="checkbox" checked={g.include} style={{ width: 20, height: 20 }} onChange={(e) => onChange({ include: e.target.checked })} />
        <b className="grow">{g.opponent || tx('studio.family.Games.33')}</b>
        <span className="st-tag sky">{tx('studio.family.Games.34')}</span>
      </label>
      {g.include && (
        <>
          <div className="st-grid2">
            <input type="date" dir="ltr" aria-label={tx('studio.family.Games.35')} value={g.date} onChange={(e) => onChange({ date: e.target.value })} />
            <input type="time" dir="ltr" aria-label={tx('studio.family.Games.36')} value={g.time} onChange={(e) => onChange({ time: e.target.value })} />
          </div>
          <div className="st-grid2">
            <input aria-label={tx('studio.family.Games.33')} placeholder={tx('studio.family.Games.33')} value={g.opponent} onChange={(e) => onChange({ opponent: e.target.value.slice(0, 60) })} />
            <select aria-label={tx('studio.family.Games.37')} value={g.home ? 'home' : 'away'} onChange={(e) => onChange({ home: e.target.value === 'home' })}>
              <option value="home">{tx('studio.family.Games.38')}</option>
              <option value="away">{tx('studio.family.Games.39')}</option>
            </select>
          </div>
          <input aria-label={tx('studio.family.Games.40')} placeholder={tx('studio.family.Games.41')} value={g.venue} onChange={(e) => onChange({ venue: e.target.value.slice(0, 80) })} />
          {!g.time && <small className="st-mut">{tx('studio.family.Games.42')}</small>}
        </>
      )}
    </div>
  );
}

function KnownRow({ g, onChange }: { g: DraftGame; onChange: (p: Partial<DraftGame>) => void }) {
  const changes = g.changes ?? [];
  return (
    <div className="st-row" style={{ display: 'grid', gap: 6, opacity: changes.length && g.update ? 1 : 0.75 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b className="grow">{g.opponent || tx('studio.family.Games.33')}</b>
        {changes.length ? <span className="st-tag amber">{tx('studio.family.Games.43')}</span> : <span className="st-tag">{tx('studio.family.Games.44')}</span>}
      </div>
      {changes.length === 0 ? (
        <span className="st-mut">{dayLabel(g.date)}{g.time ? ` · ${g.time}` : ''}{tx('studio.family.Games.45')}</span>
      ) : (
        <>
          {changes.map((c) => (
            <span key={c.field} className="st-mut">{changeLabel[c.field]}: <s>{c.old}</s> ← <b style={{ color: 'var(--st-ink)' }}>{c.new}</b></span>
          ))}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={!!g.update} style={{ width: 20, height: 20 }} onChange={(e) => onChange({ update: e.target.checked })} />
            {tx('studio.family.Games.46')}
          </label>
        </>
      )}
    </div>
  );
}
