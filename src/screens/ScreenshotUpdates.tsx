/**
 * Updates from a screenshot (or PDF / Excel / CSV), read for free in the phone:
 *  - LeagueSnapshotSheet: the league table. Any member of the team can save it;
 *    it is shown next to the table computed from IFA results, marked as a
 *    screenshot, and never changes that table.
 *  - RosterFromFileSheet: the team roster (staff). Names are compared with the
 *    roster; staff pick who to add and who to take off (history kept).
 * Every row is shown for review and can be fixed before anything is saved.
 */
import { useRef, useState } from 'react';
import { BottomSheet } from '../components/shell';
import { Button, Tag } from '../components/ui';
import { Err } from '../components/form';
import { addPlayer, friendlyError, type Player } from '../lib/api';
import { endAssignment } from '../lib/clubApi';
import type { LeagueRow } from '../lib/leagueApi';
import {
  ACCEPT,
  compareRoster,
  fullName,
  orientWithComputed,
  readLeagueTableFile,
  readRosterFile,
  saveLeagueSnapshot,
  splitName,
  TableReadError,
  type DraftLeagueRow,
  type RosterCompare,
} from '../lib/screenshotTables';
import { UploadIntro } from '../components/IfaSteps';
import '../theme/coach.css';
import { tx } from '../i18n';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const errText = (e: unknown) => (e instanceof TableReadError ? e.message : friendlyError(e));

function usePicker() {
  const ref = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [progress, setProgress] = useState('');
  return { ref, fileName, setFileName, progress, setProgress, open: () => ref.current?.click(), clear: () => ref.current && (ref.current.value = '') };
}

/* ------------------------------------------------------------ league */

export function LeagueSnapshotSheet({
  open,
  teamId,
  computed,
  onClose,
  onSaved,
}: {
  open: boolean;
  teamId: string;
  computed?: LeagueRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const pk = usePicker();
  const [rows, setRows] = useState<DraftLeagueRow[] | null>(null);
  const [warning, setWarning] = useState('');
  const [takenOn, setTakenOn] = useState(today());
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function reset() {
    setRows(null);
    setWarning('');
    setError(null);
    setDone(false);
    setTakenOn(today());
    pk.setFileName('');
    pk.clear();
  }
  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    reset();
    pk.setFileName(file.name);
    setBusy('reading');
    try {
      const r = await readLeagueTableFile(file, pk.setProgress);
      setRows(orientWithComputed(r.rows, computed));
      setWarning(r.warning);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
      pk.setProgress('');
    }
  }

  const edit = (key: string, patch: Partial<DraftLeagueRow>) => setRows((rs) => rs?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null);
  const chosen = (rows ?? []).filter((r) => r.include && r.name.trim());

  async function save() {
    setBusy('saving');
    setError(null);
    try {
      await saveLeagueSnapshot(teamId, chosen, takenOn);
      setDone(true);
      setRows(null);
      onSaved();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
    }
  }

  return (
    <BottomSheet open={open} onClose={close} title={tx('screens.ScreenshotUpdates.0')}>
      <div className="ip-form ip-form--sheet">
        <input ref={pk.ref} type="file" accept={ACCEPT} hidden onChange={(e) => void pick(e.target.files?.[0])} />
        {done ? (
          <>
            <p className="ip-success" role="status">
              {tx('screens.ScreenshotUpdates.1')}
            </p>
            <Button variant="primary" block onClick={close}>
              {tx('screens.ScreenshotUpdates.2')}
            </Button>
          </>
        ) : !rows ? (
          <>
            <UploadIntro
              teamId={teamId}
              kind="table"
              busy={busy === 'reading'}
              progress={pk.progress}
              fileName={pk.fileName}
              onPick={pk.open}
              fallback={tx('screens.ScreenshotUpdates.3')}
            />
            <Err error={error} />
          </>
        ) : (
          <>
            <p className="ip-muted">
              {tx('screens.ScreenshotUpdates.4')}{' '}{rows.length}{' '}{tx('screens.ScreenshotUpdates.5')}
            </p>
            {warning && <p className="ip-muted">{warning}</p>}
            <label className="ip-field">
              <span className="ip-field-label">{tx('screens.ScreenshotUpdates.6')}</span>
              <input className="ip-input" type="date" dir="ltr" value={takenOn} max={today()} onChange={(e) => setTakenOn(e.target.value)} />
            </label>
            <div className="ip-stack ip-stack--tight">
              {rows.map((r) => (
                <LeagueDraftRow key={r.key} r={r} onChange={(p) => edit(r.key, p)} />
              ))}
            </div>
            <Err error={error} />
            <Button variant="primary" block disabled={!!busy || chosen.length < 2 || !takenOn} onClick={() => void save()}>
              {busy === 'saving' ? tx('screens.ScreenshotUpdates.7') : tx('screens.ScreenshotUpdates.8', { v0: chosen.length })}
            </Button>
            <Button variant="ghost" block disabled={!!busy} onClick={reset}>
              {tx('screens.ScreenshotUpdates.9')}
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}

const numVal = (v: number | null) => (v == null ? '' : String(v));
const toNum = (s: string): number | null => (s.trim() === '' || Number.isNaN(+s) ? null : Math.max(0, Math.min(999, Math.round(+s))));

function LeagueDraftRow({ r, onChange }: { r: DraftLeagueRow; onChange: (p: Partial<DraftLeagueRow>) => void }) {
  const num = (field: keyof DraftLeagueRow, label: string) => (
    <label className="ip-snap-num">
      <span>{label}</span>
      <input
        className="ip-input"
        inputMode="numeric"
        dir="ltr"
        aria-label={label}
        value={numVal(r[field] as number | null)}
        onChange={(e) => onChange({ [field]: toNum(e.target.value) } as Partial<DraftLeagueRow>)}
      />
    </label>
  );
  return (
    <div className="ip-card ip-card--default ip-card--padded" style={{ opacity: r.include ? 1 : 0.6 }}>
      <label className="ip-check">
        <input type="checkbox" checked={r.include} onChange={(e) => onChange({ include: e.target.checked })} />
        <strong>
          {r.pos}. {r.name || tx('screens.ScreenshotUpdates.10')}
        </strong>
        {r.doubt && <Tag tone="warning">{tx('screens.ScreenshotUpdates.11')}</Tag>}
      </label>
      {r.include && (
        <div className="ip-stack ip-stack--tight">
          {r.doubt && <p className="ip-muted">{r.doubt}</p>}
          <div className="ip-field-row">
            <input className="ip-input ip-snap-pos" inputMode="numeric" dir="ltr" aria-label={tx('screens.ScreenshotUpdates.12')} value={r.pos || ''} onChange={(e) => onChange({ pos: toNum(e.target.value) ?? 0 })} />
            <input className="ip-input" aria-label={tx('screens.ScreenshotUpdates.13')} value={r.name} onChange={(e) => onChange({ name: e.target.value.slice(0, 60) })} />
          </div>
          <div className="ip-snap-nums">
            {num('played', tx('screens.ScreenshotUpdates.14'))}
            {num('won', tx('screens.ScreenshotUpdates.15'))}
            {num('drawn', tx('screens.ScreenshotUpdates.16'))}
            {num('lost', tx('screens.ScreenshotUpdates.17'))}
            {num('goals_for', tx('screens.ScreenshotUpdates.18'))}
            {num('goals_against', tx('screens.ScreenshotUpdates.19'))}
            {num('points', tx('screens.ScreenshotUpdates.20'))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ roster */

export function RosterFromFileSheet({
  open,
  teamId,
  teamName,
  roster,
  onClose,
  onDone,
}: {
  open: boolean;
  teamId: string;
  teamName: string;
  roster: Player[];
  onClose: () => void;
  onDone: () => void;
}) {
  const pk = usePicker();
  const [cmp, setCmp] = useState<RosterCompare | null>(null);
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState<'' | 'reading' | 'saving'>('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; removed: number; failed: string[] } | null>(null);

  function reset() {
    setCmp(null);
    setWarning('');
    setError(null);
    setResult(null);
    pk.setFileName('');
    pk.clear();
  }
  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    reset();
    pk.setFileName(file.name);
    setBusy('reading');
    try {
      const r = await readRosterFile(file, teamName, pk.setProgress);
      setCmp(compareRoster(r.players, roster));
      setWarning(r.warning);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy('');
      pk.setProgress('');
    }
  }

  const toAdd = cmp?.added.filter((p) => p.include && p.name.trim()) ?? [];
  const toRemove = cmp?.missing.filter((p) => p.include) ?? [];

  async function apply() {
    if (toRemove.length && !window.confirm(tx('screens.ScreenshotUpdates.21', { v0: toRemove.length }))) return;
    setBusy('saving');
    setError(null);
    const failed: string[] = [];
    let added = 0;
    let removed = 0;
    // a shirt number already taken in the team is left empty (numbers are unique per team)
    const taken = new Set(roster.filter((r) => !toRemove.some((x) => x.id === r.id)).map((r) => r.shirt_number).filter((n) => n != null));
    for (const p of toAdd) {
      const { first, last } = splitName(p.name);
      const number = p.shirt != null && !taken.has(p.shirt) ? p.shirt : null;
      if (number != null) taken.add(number);
      try {
        await addPlayer(teamId, { first: first.slice(0, 40), last: last.slice(0, 40), number, position: p.position, birthYear: p.birth_year });
        added++;
      } catch (e) {
        failed.push(`${p.name}: ${friendlyError(e)}`);
      }
    }
    for (const p of toRemove) {
      try {
        await endAssignment(p.id, teamId, tx('screens.ScreenshotUpdates.22'));
        removed++;
      } catch (e) {
        failed.push(`${fullName(p)}: ${friendlyError(e)}`);
      }
    }
    setBusy('');
    setResult({ added, removed, failed });
    setCmp(null);
    if (added || removed) onDone();
  }

  return (
    <BottomSheet open={open} onClose={close} title={tx('screens.ScreenshotUpdates.23')}>
      <div className="ip-form ip-form--sheet">
        <input ref={pk.ref} type="file" accept={ACCEPT} hidden onChange={(e) => void pick(e.target.files?.[0])} />
        {result ? (
          <>
            <p className="ip-success" role="status">
              {result.added || result.removed
                ? tx('screens.ScreenshotUpdates.24', { v0: result.added, v1: result.removed })
                : tx('screens.ScreenshotUpdates.25')}
            </p>
            {result.failed.length > 0 && (
              <p className="ip-error" role="alert">
                {tx('screens.ScreenshotUpdates.26')}{' '}{result.failed.join(' · ')}
              </p>
            )}
            <Button variant="primary" block onClick={close}>
              {tx('screens.ScreenshotUpdates.2')}
            </Button>
          </>
        ) : !cmp ? (
          <>
            <UploadIntro
              teamId={teamId}
              kind="roster"
              busy={busy === 'reading'}
              progress={pk.progress}
              fileName={pk.fileName}
              onPick={pk.open}
              fallback={tx('screens.ScreenshotUpdates.27', { v0: teamName })}
            />
            <Err error={error} />
          </>
        ) : (
          <>
            <p className="ip-muted">
              {tx('screens.ScreenshotUpdates.28')}{' '}{cmp.added.length + cmp.same.length}{' '}{tx('screens.ScreenshotUpdates.29')}{' '}{cmp.same.length}{' '}{tx('screens.ScreenshotUpdates.30')}{' '}{cmp.added.length}{' '}{tx('screens.ScreenshotUpdates.31')}{' '}{cmp.missing.length}{' '}{tx('screens.ScreenshotUpdates.32')}
            </p>
            {warning && <p className="ip-muted">{warning}</p>}

            {cmp.added.length > 0 && (
              <div className="ip-stack ip-stack--tight">
                <strong>{tx('screens.ScreenshotUpdates.33')}</strong>
                {cmp.added.map((p) => (
                  <div key={p.key} className="ip-card ip-card--default ip-card--padded" style={{ opacity: p.include ? 1 : 0.6 }}>
                    <label className="ip-check">
                      <input
                        type="checkbox"
                        checked={p.include}
                        onChange={(e) => setCmp((c) => c && { ...c, added: c.added.map((x) => (x.key === p.key ? { ...x, include: e.target.checked } : x)) })}
                      />
                      <strong>{p.name || tx('screens.ScreenshotUpdates.34')}</strong>
                      {p.birth_year && <Tag>{tx('screens.ScreenshotUpdates.35')}{' '}{p.birth_year}</Tag>}
                      {p.shirt != null && <Tag>#{p.shirt}</Tag>}
                    </label>
                    {p.include && (
                      <input
                        className="ip-input"
                        aria-label={tx('screens.ScreenshotUpdates.36')}
                        value={p.name}
                        onChange={(e) => setCmp((c) => c && { ...c, added: c.added.map((x) => (x.key === p.key ? { ...x, name: e.target.value.slice(0, 60) } : x)) })}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            {cmp.missing.length > 0 && (
              <div className="ip-stack ip-stack--tight">
                <strong>{tx('screens.ScreenshotUpdates.37')}</strong>
                <p className="ip-muted">{tx('screens.ScreenshotUpdates.38')}</p>
                {cmp.missing.map((p) => (
                  <label key={p.id} className="ip-check ip-card ip-card--default ip-card--padded">
                    <input
                      type="checkbox"
                      checked={p.include}
                      onChange={(e) => setCmp((c) => c && { ...c, missing: c.missing.map((x) => (x.id === p.id ? { ...x, include: e.target.checked } : x)) })}
                    />
                    <span>{tx('screens.ScreenshotUpdates.39')}{' '}{fullName(p)}</span>
                  </label>
                ))}
              </div>
            )}

            {cmp.same.length > 0 && (
              <details>
                <summary className="ip-muted">{tx('screens.ScreenshotUpdates.40')}{' '}{cmp.same.length}</summary>
                <p className="ip-muted">{cmp.same.map((s) => fullName(s.player)).join(' · ')}</p>
              </details>
            )}

            <Err error={error} />
            <Button variant="primary" block disabled={!!busy || toAdd.length + toRemove.length === 0} onClick={() => void apply()}>
              {busy === 'saving'
                ? tx('screens.ScreenshotUpdates.41')
                : toAdd.length + toRemove.length === 0
                  ? tx('screens.ScreenshotUpdates.42')
                  : tx('screens.ScreenshotUpdates.43', { v0: [toAdd.length && tx('screens.ScreenshotUpdates.44', { v0: toAdd.length }), toRemove.length && tx('screens.ScreenshotUpdates.45', { v0: toRemove.length })].filter(Boolean).join(', ') })}
            </Button>
            <Button variant="ghost" block disabled={!!busy} onClick={reset}>
              {tx('screens.ScreenshotUpdates.9')}
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
