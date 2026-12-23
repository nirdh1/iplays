/**
 * Career page: medical clearance (parents + medical staff). Positions and
 * affiliations live in CareerAffiliations.tsx; body measurements in the
 * parent-only private area (DevelopmentSection.tsx).
 * The server returns null for a part the viewer may not see, and the part
 * is then not rendered at all.
 */
import '../theme/career.css';
import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { BottomSheet } from '../components/shell';
import { Button, Card, SectionHeader, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  addMedicalClearance,
  daysUntil,
  dayLabel,
  removeRecord,
  type Career,
} from '../lib/careerApi';
import { tx } from '../i18n';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

/* ---------------------------------------------------------------- medical */

export function MedicalSection({ career, onChanged }: { career: Career; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = career.medical;
  if (list === null) return null;
  const editable = career.can_edit_medical;
  const current = list[0]; // newest valid_until first
  const days = current ? daysUntil(current.valid_until) : null;
  const status =
    !current ? { tone: 'warning' as const, text: tx('screens.CareerProfile.0') }
    : days! < 0 ? { tone: 'warning' as const, text: tx('screens.CareerProfile.1') }
    : days! <= 30 ? { tone: 'warning' as const, text: tx('screens.CareerProfile.2', { v0: days }) }
    : { tone: 'lime' as const, text: tx('screens.CareerProfile.3') };

  async function remove(id: string) {
    if (!window.confirm(tx('screens.CareerProfile.4'))) return;
    try {
      await removeRecord('medical', id);
      await onChanged();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <section>
      <SectionHeader title={tx('screens.CareerProfile.5')} icon="shield" />
      <Card>
        <div className="ip-medical-status">
          <Tag tone={status.tone} icon={status.tone === 'lime' ? 'check' : undefined}>
            {status.text}
          </Tag>
          {current && (
            <span className="ip-muted">
              {tx('screens.CareerProfile.6')}{' '}{dayLabel(current.valid_until)}
              {current.issuer && ` · ${current.issuer}`}
            </span>
          )}
        </div>
        {editable && list.length > 0 && (
          <ul className="ip-fitness-list ip-fitness-list--manage">
            {list.map((m) => (
              <li key={m.id}>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {dayLabel(m.issued_on)} – {dayLabel(m.valid_until)}
                  </span>
                  <span className="ip-list-row-sub">{m.issuer || ' '}</span>
                </span>
                <button type="button" className="ip-icon-btn" aria-label={tx('screens.CareerProfile.7')} onClick={() => remove(m.id)}>
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Err error={error} />
        {editable && (
          <div className="ip-btn-row">
            <Button variant="secondary" size="sm" icon="plus" onClick={() => setOpen(true)}>
              {current ? tx('screens.CareerProfile.8') : tx('screens.CareerProfile.9')}
            </Button>
          </div>
        )}
        <p className="ip-footnote">{tx('screens.CareerProfile.10')}</p>
      </Card>
      {editable && <MedicalSheet open={open} career={career} onClose={() => setOpen(false)} onSaved={onChanged} />}
    </section>
  );
}

function addYear(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function MedicalSheet({ open, career, onClose, onSaved }: { open: boolean; career: Career; onClose: () => void; onSaved: () => Promise<void> }) {
  const [issued, setIssued] = useState(today());
  const [until, setUntil] = useState(addYear(today()));
  const [issuer, setIssuer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setIssued(today());
      setUntil(addYear(today()));
      setIssuer('');
      setError(null);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (until < issued) {
      setError(tx('screens.CareerProfile.11'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addMedicalClearance({ playerId: career.player.id, issued, validUntil: until, issuer: issuer.trim() });
      await onSaved();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.CareerProfile.12', { v0: career.player.first_name })}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.CareerProfile.13')}>
          <input
            className="ip-input"
            type="date"
            dir="ltr"
            max={today()}
            value={issued}
            onChange={(e) => {
              setIssued(e.target.value);
              if (e.target.value) setUntil(addYear(e.target.value));
            }}
            required
          />
        </Field>
        <Field label={tx('screens.CareerProfile.14')}>
          <input className="ip-input" type="date" dir="ltr" value={until} onChange={(e) => setUntil(e.target.value)} required />
        </Field>
        <Field label={tx('screens.CareerProfile.15')}>
          <input className="ip-input" value={issuer} onChange={(e) => setIssuer(e.target.value.slice(0, 80))} placeholder={tx('screens.CareerProfile.16')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.CareerProfile.17') : tx('screens.CareerProfile.18')}
        </Button>
      </form>
    </BottomSheet>
  );
}
