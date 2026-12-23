import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { Sheet } from '../TimeGrid';
import { addTrainee, friendly, saveTraineeDetails, type Business, type Trainee } from '../data';
import { hasLetter, parseFile, parseText, type ImportRow } from '../importList';
import { tx } from '../../i18n';

type Row = ImportRow & { on: boolean; dup: boolean };
type Who = 'players' | 'parents';

/**
 * Add many trainees at once from a list the coach already has: an Excel / CSV file, phone contacts (.vcf),
 * a WhatsApp chat export, or pasted text. The coach sees every row, fixes names and picks who to add.
 */
export function ImportTrainees({ business, existing, onDone }: { business: Business; existing: Trainee[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [who, setWho] = useState<Who>('players');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');

  const known = new Set(existing.map((t) => `${t.first_name} ${t.last_name}`.trim().toLowerCase()));
  const load = (list: ImportRow[]) => {
    if (!list.length) return setError(tx('studio.coach.ImportTrainees.0'));
    setError('');
    setRows(list.map((r) => {
      const dup = !!r.first && known.has(`${r.first} ${r.last}`.trim().toLowerCase());
      return { ...r, dup, on: !dup };
    }));
  };
  const asParents = (list: Row[], w: Who): Row[] =>
    // a parents' list: the person is the contact, and the coach types the child's first name
    list.map((r) => (w === 'parents' && !r.contact ? { ...r, contact: [r.first, r.last].filter(Boolean).join(' '), first: '', on: r.on } : r));
  const close = () => { setOpen(false); setRows(null); setPaste(''); setError(''); setProgress(''); };

  if (!open) {
    return (
      <button type="button" className="st-btn plain" style={{ width: '100%', minHeight: 40 }} onClick={() => setOpen(true)}>
        <Icon name="team" size={18} />{' '}{tx('studio.coach.ImportTrainees.1')}
      </button>
    );
  }

  const ready = (rows ?? []).filter((r) => r.on && hasLetter(r.first.trim()));
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const run = async () => {
    setBusy(true);
    setError('');
    let done = 0;
    try {
      for (const r of ready) {
        setProgress(tx('studio.coach.ImportTrainees.2', { v0: done + 1, v1: ready.length }));
        const year = r.year && r.year >= 2000 && r.year <= 2030 ? r.year : null;
        const id = await addTrainee(business.id, r.first.trim().slice(0, 40), r.last.trim().slice(0, 40), year);
        if (r.phone || r.contact) await saveTraineeDetails(business.id, id, { contact_name: r.contact.slice(0, 80), contact_phone: r.phone.slice(0, 30), price: null, notes: '' });
        done++;
      }
      setProgress(tx('studio.coach.ImportTrainees.3', { v0: done }));
      onDone();
      close();
    } catch (x) {
      setError(tx('studio.coach.ImportTrainees.4', { v0: done, v1: ready.length, v2: friendly(x) }));
      setProgress('');
      if (done) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title={tx('studio.coach.ImportTrainees.5')} onClose={() => !busy && close()}>
      {!rows ? (
        <div className="st-form" style={{ display: 'grid', gap: 12 }}>
          <span className="st-mut">{tx('studio.coach.ImportTrainees.6')}</span>
          <label className="st-btn line" style={{ position: 'relative', justifyContent: 'center' }}>
            <Icon name="plus" size={18} />{' '}{tx('studio.coach.ImportTrainees.7')}
            <input type="file" aria-label={tx('studio.coach.ImportTrainees.8')} accept=".xlsx,.csv,.tsv,.vcf,.txt,text/csv,text/vcard,text/plain"
              style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try { load(await parseFile(f)); } catch (x) {
                  setError(x instanceof Error && x.message === 'old excel' ? tx('studio.coach.ImportTrainees.9') : tx('studio.coach.ImportTrainees.10'));
                }
              }} />
          </label>
          <details className="st-mut" style={{ fontSize: 14 }}>
            <summary>{tx('studio.coach.ImportTrainees.11')}</summary>
            <ul style={{ margin: '6px 0 0', paddingInlineStart: 18, display: 'grid', gap: 4 }}>
              <li><b>{tx('studio.coach.ImportTrainees.12')}</b>{' '}{tx('studio.coach.ImportTrainees.13')}</li>
              <li><b>{tx('studio.coach.ImportTrainees.14')}</b>{' '}{tx('studio.coach.ImportTrainees.15')}</li>
              <li><b>{tx('studio.coach.ImportTrainees.16')}</b>{' '}{tx('studio.coach.ImportTrainees.17')}</li>
              <li><b>{tx('studio.coach.ImportTrainees.18')}</b>{' '}{tx('studio.coach.ImportTrainees.19')}</li>
            </ul>
          </details>
          <label>{tx('studio.coach.ImportTrainees.20')}
            <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={tx('studio.coach.ImportTrainees.21')} />
          </label>
          <button type="button" className="st-btn" disabled={!paste.trim()} onClick={() => load(parseText(paste))}>{tx('studio.coach.ImportTrainees.22')}</button>
          <ErrorLine text={error} />
        </div>
      ) : (
        <div className="st-form" style={{ display: 'grid', gap: 10 }}>
          <div className="st-chips" role="radiogroup" aria-label={tx('studio.coach.ImportTrainees.23')}>
            {([['players', tx('studio.coach.ImportTrainees.24')], ['parents', tx('studio.coach.ImportTrainees.25')]] as [Who, string][]).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={who === k} className={who === k ? 'st-chip on' : 'st-chip'}
                onClick={() => { if (who !== k) { setRows((rs) => rs && (k === 'parents' ? asParents(rs, k) : rs.map((r) => (r.contact && !r.first ? { ...r, ...splitBack(r.contact), contact: '' } : r)))); setWho(k); } }}>{l}</button>
            ))}
          </div>
          {who === 'parents' && <span className="st-mut">{tx('studio.coach.ImportTrainees.26')}</span>}
          <span className="st-mut">{ready.length}{' '}{tx('studio.coach.ImportTrainees.27')}{' '}{rows.length}{' '}{tx('studio.coach.ImportTrainees.28')}</span>
          <div style={{ display: 'grid', gap: 8, maxHeight: '52dvh', overflowY: 'auto', paddingInlineEnd: 2 }}>
            {rows.map((r, i) => (
              <div key={i} className="st-row" style={{ display: 'grid', gap: 6, gridTemplateColumns: 'auto 1fr', alignItems: 'start', opacity: r.on ? 1 : 0.55 }}>
                <input type="checkbox" aria-label={tx('studio.coach.ImportTrainees.29', { v0: r.first || r.contact || r.phone })} checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} style={{ marginTop: 10 }} />
                <div style={{ display: 'grid', gap: 6 }}>
                  <div className="st-grid2">
                    <input aria-label={tx('studio.coach.ImportTrainees.30')} placeholder={who === 'parents' ? tx('studio.coach.ImportTrainees.31') : tx('studio.coach.ImportTrainees.32')} maxLength={40} value={r.first} onChange={(e) => set(i, { first: e.target.value })} />
                    <input aria-label={tx('studio.coach.ImportTrainees.33')} placeholder={tx('studio.coach.ImportTrainees.33')} maxLength={40} value={r.last} onChange={(e) => set(i, { last: e.target.value })} />
                  </div>
                  <div className="st-grid2">
                    <input aria-label={tx('studio.coach.ImportTrainees.34')} placeholder={tx('studio.coach.ImportTrainees.34')} dir="ltr" inputMode="tel" maxLength={30} value={r.phone} onChange={(e) => set(i, { phone: e.target.value })} />
                    <input aria-label={tx('studio.coach.ImportTrainees.35')} placeholder={tx('studio.coach.ImportTrainees.35')} inputMode="numeric" maxLength={4} value={r.year ?? ''} onChange={(e) => set(i, { year: /^\d{4}$/.test(e.target.value) ? Number(e.target.value) : null })} />
                  </div>
                  {who === 'parents' && <input aria-label={tx('studio.coach.ImportTrainees.36')} placeholder={tx('studio.coach.ImportTrainees.36')} maxLength={80} value={r.contact} onChange={(e) => set(i, { contact: e.target.value })} />}
                  {r.dup && <span className="st-tag amber" style={{ justifySelf: 'start' }}>{tx('studio.coach.ImportTrainees.37')}</span>}
                  {r.on && !r.first.trim() && <span className="st-tag amber" style={{ justifySelf: 'start' }}>{tx('studio.coach.ImportTrainees.38')}</span>}
                </div>
              </div>
            ))}
          </div>
          <ErrorLine text={error} />
          {progress && <span className="st-mut" role="status">{progress}</span>}
          <div className="st-actions">
            <button type="button" className="st-btn" disabled={busy || !ready.length} onClick={() => void run()}>{busy ? tx('studio.coach.ImportTrainees.39') : tx('studio.coach.ImportTrainees.40', { v0: ready.length })}</button>
            <button type="button" className="st-btn plain" disabled={busy} onClick={() => { setRows(null); setError(''); }}>{tx('studio.coach.ImportTrainees.41')}</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

const splitBack = (full: string) => {
  const p = full.trim().split(/\s+/);
  return { first: p[0] ?? '', last: p.slice(1).join(' ') };
};
