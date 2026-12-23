/**
 * "טעינת לוח משחקים מקובץ": pick a screenshot / photo, PDF, Excel or CSV of the
 * team's schedule, review and fix every game, then save the chosen ones.
 * Staff and any member of the team (a parent too) can use it.
 */
import { useEffect, useRef, useState } from 'react';
import { getTeamLeagueTable, ourRow } from '../lib/leagueApi';
import { BottomSheet } from '../components/shell';
import { Button, Tag } from '../components/ui';
import { Err } from '../components/form';
import { friendlyError } from '../lib/api';
import { competitionLabel, type Competition, type Match } from '../lib/matchApi';
import { ACCEPT, applyGameUpdates, changeLabel, importGames, markDuplicates, readScheduleFile, ScheduleReadError, type DraftGame } from '../lib/scheduleImport';
import { UploadIntro } from '../components/IfaSteps';
import '../theme/coach.css';
import { tx } from '../i18n';

export function ScheduleImportSheet({
  open,
  teamId,
  teamName,
  existing,
  onClose,
  onDone,
}: {
  open: boolean;
  teamId: string;
  teamName: string;
  existing: Match[];
  onClose: () => void;
  onDone: (added: number) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  // the team's name on the IFA site (e.g. "הפועל ר״ג צפון"), matched as well as the app name
  const [ifaName, setIfaName] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getTeamLeagueTable(teamId)
      .then((t) => live && setIfaName((t && ourRow(t)?.name) || ''))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open, teamId]);
  const [games, setGames] = useState<DraftGame[] | null>(null);
  const [warning, setWarning] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; skipped: number; updated: number; failed: number } | null>(null);

  function reset() {
    setGames(null);
    setWarning('');
    setFileName('');
    setError(null);
    setResult(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    reset();
    setFileName(file.name);
    setBusy('reading');
    try {
      const r = await readScheduleFile(file, teamName, setProgress, ifaName ? [ifaName] : []);
      setGames(markDuplicates(r.games, existing));
      setWarning(r.warning);
      if (r.games.length === 0) setError(tx('screens.ScheduleImport.0', { v0: teamName }));
    } catch (e) {
      setError(e instanceof ScheduleReadError ? e.message : friendlyError(e));
    } finally {
      setBusy('');
      setProgress('');
    }
  }

  const edit = (key: string, patch: Partial<DraftGame>) => setGames((gs) => gs?.map((g) => (g.key === key ? { ...g, ...patch } : g)) ?? null);
  const chosen = (games ?? []).filter((g) => !g.duplicate && g.include && g.opponent.trim() && g.date);
  const updates = (games ?? []).filter((g) => g.duplicate && g.update && g.changes?.length && g.date);
  const known = (games ?? []).filter((g) => g.duplicate);
  const unchanged = known.filter((g) => !g.changes?.length).length;
  const withChanges = known.length - unchanged;

  async function save() {
    setBusy('saving');
    setError(null);
    try {
      const u = updates.length ? await applyGameUpdates(updates) : { updated: 0, failed: 0 };
      const r = chosen.length ? await importGames(teamId, chosen) : { added: 0, skipped: 0 };
      setResult({ ...r, ...u });
      setGames(null);
      onDone(r.added + u.updated);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy('');
    }
  }

  return (
    <BottomSheet open={open} onClose={close} title={tx('screens.ScheduleImport.1')}>
      <div className="ip-form ip-form--sheet">
        <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => void pick(e.target.files?.[0])} />

        {result ? (
          <>
            <p className="ip-success" role="status">
              {result.added > 0 || result.updated === 0 ? tx('screens.ScheduleImport.2', { v0: result.added, v1: teamName }) : ''}
              {result.updated > 0 && tx('screens.ScheduleImport.3', { v0: result.updated })}
              {result.skipped > 0 && tx('screens.ScheduleImport.4', { v0: result.skipped })}
              {result.failed > 0 && tx('screens.ScheduleImport.5', { v0: result.failed })}
            </p>
            <Button variant="secondary" block onClick={reset}>
              {tx('screens.ScheduleImport.6')}
            </Button>
            <Button variant="primary" block onClick={close}>
              {tx('screens.ScheduleImport.7')}
            </Button>
          </>
        ) : !games ? (
          <>
            <UploadIntro
              teamId={teamId}
              kind="games"
              busy={busy === 'reading'}
              progress={progress}
              fileName={fileName}
              onPick={() => fileRef.current?.click()}
              fallback={tx('screens.ScheduleImport.8', { v0: teamName })}
            />
          </>
        ) : (
          <>
            <p className="ip-muted">
              {tx('screens.ScheduleImport.9')}{' '}{games.length}{' '}{tx('screens.ScheduleImport.10')}{fileName ? tx('screens.ScheduleImport.11', { v0: fileName }) : tx('screens.ScheduleImport.12')}{tx('screens.ScheduleImport.13')}
            </p>
            {known.length > 0 && (
              <p className="ip-muted" role="status">
                {known.length}{' '}{tx('screens.ScheduleImport.14')}{' '}
                {withChanges === 0
                  ? tx('screens.ScheduleImport.15')
                  : tx('screens.ScheduleImport.16', { v0: unchanged > 0 ? tx('screens.ScheduleImport.40', { v0: unchanged }) : '', v1: withChanges })}
              </p>
            )}
            {warning && <p className="ip-muted">{warning}</p>}
            <div className="ip-stack ip-stack--tight">
              {games.map((g) => (
                <GameRow key={g.key} g={g} onChange={(p) => edit(g.key, p)} />
              ))}
            </div>
            <Err error={error} />
            <Button variant="primary" block disabled={!!busy || chosen.length + updates.length === 0} onClick={() => void save()}>
              {busy === 'saving' ? tx('screens.ScheduleImport.17') : saveLabel(chosen.length, updates.length)}
            </Button>
            <Button variant="ghost" block disabled={!!busy} onClick={reset}>
              {tx('screens.ScheduleImport.18')}
            </Button>
          </>
        )}
        {!games && <Err error={error} />}
      </div>
    </BottomSheet>
  );
}

function saveLabel(add: number, upd: number) {
  if (add && upd) return tx('screens.ScheduleImport.19', { v0: add, v1: upd });
  if (upd) return upd === 1 ? tx('screens.ScheduleImport.20') : tx('screens.ScheduleImport.21', { v0: upd });
  if (!add) return tx('screens.ScheduleImport.22');
  return tx('screens.ScheduleImport.23', { v0: add });
}

const roundLabel = (r: string) => (/^\d+$/.test(r) ? tx('screens.ScheduleImport.24', { v0: r }) : r);

function GameRow({ g, onChange }: { g: DraftGame; onChange: (p: Partial<DraftGame>) => void }) {
  if (g.duplicate) return <KnownGameRow g={g} onChange={onChange} />;
  return (
    <div className="ip-card ip-card--default ip-card--padded" style={{ opacity: g.include ? 1 : 0.6 }}>
      <label className="ip-check">
        <input type="checkbox" checked={g.include} onChange={(e) => onChange({ include: e.target.checked })} />
        <strong>{g.opponent || tx('screens.ScheduleImport.25')}</strong>
        {g.round && <Tag>{roundLabel(g.round)}</Tag>}
        <Tag tone="lime">{tx('screens.ScheduleImport.26')}</Tag>
      </label>
      {g.include && (
        <div className="ip-stack ip-stack--tight">
          <div className="ip-field-row">
            <input className="ip-input" type="date" dir="ltr" aria-label={tx('screens.ScheduleImport.27')} value={g.date} onChange={(e) => onChange({ date: e.target.value })} />
            <input className="ip-input" type="time" dir="ltr" aria-label={tx('screens.ScheduleImport.28')} value={g.time} onChange={(e) => onChange({ time: e.target.value })} />
          </div>
          <input className="ip-input" aria-label={tx('screens.ScheduleImport.25')} value={g.opponent} onChange={(e) => onChange({ opponent: e.target.value.slice(0, 60) })} placeholder={tx('screens.ScheduleImport.25')} />
          <div className="ip-field-row">
            <select className="ip-input" aria-label={tx('screens.ScheduleImport.29')} value={g.home ? 'home' : 'away'} onChange={(e) => onChange({ home: e.target.value === 'home' })}>
              <option value="home">{tx('screens.ScheduleImport.30')}</option>
              <option value="away">{tx('screens.ScheduleImport.31')}</option>
            </select>
            <select className="ip-input" aria-label={tx('screens.ScheduleImport.32')} value={g.competition} onChange={(e) => onChange({ competition: e.target.value as Competition })}>
              {(Object.keys(competitionLabel) as Competition[]).map((c) => (
                <option key={c} value={c}>
                  {competitionLabel[c]}
                </option>
              ))}
            </select>
          </div>
          <input className="ip-input" aria-label={tx('screens.ScheduleImport.33')} value={g.venue} onChange={(e) => onChange({ venue: e.target.value.slice(0, 80) })} placeholder={tx('screens.ScheduleImport.34')} />
        </div>
      )}
    </div>
  );
}

/** A game that is already in the schedule: "no change", or what changed (old ← new) and whether to apply it. */
function KnownGameRow({ g, onChange }: { g: DraftGame; onChange: (p: Partial<DraftGame>) => void }) {
  const changes = g.changes ?? [];
  const day = g.date.split('-').reverse().slice(0, 2).map(Number).join('.');
  return (
    <div className="ip-card ip-card--default ip-card--padded" style={{ opacity: changes.length && g.update ? 1 : 0.75 }}>
      <div className="ip-check">
        <strong>{g.opponent || tx('screens.ScheduleImport.25')}</strong>
        {g.round && <Tag>{roundLabel(g.round)}</Tag>}
        {changes.length ? <Tag tone="warning">{tx('screens.ScheduleImport.35')}</Tag> : <Tag>{tx('screens.ScheduleImport.36')}</Tag>}
      </div>
      {changes.length === 0 ? (
        <p className="ip-muted">
          {day}
          {g.time ? ` · ${g.time}` : ''}
          {g.venue ? ` · ${g.venue}` : ''}{tx('screens.ScheduleImport.37')}
        </p>
      ) : (
        <div className="ip-stack ip-stack--tight">
          <ul className="ip-game-changes">
            {changes.map((c) => (
              <li key={c.field}>
                <span className="ip-muted">{changeLabel[c.field]}:</span> <s>{c.old}</s> ← <strong>{c.new}</strong>
              </li>
            ))}
          </ul>
          <label className="ip-check">
            <input type="checkbox" checked={!!g.update} onChange={(e) => onChange({ update: e.target.checked })} />
            {tx('screens.ScheduleImport.38')}
          </label>
          {g.moved && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ duplicate: false, match: undefined, changes: undefined, update: false, moved: false, include: true })}>
              {tx('screens.ScheduleImport.39')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
