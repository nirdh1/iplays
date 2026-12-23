/**
 * "מחיקת חשבון" on the user's own details page (#me and #studio/me). Asking signs the user out;
 * signing in again shows the open request with a button to cancel it.
 */
import { useEffect, useState } from 'react';
import { Button, Card, SectionHeader } from './ui';
import { useAuth } from '../auth/AuthContext';
import { cancelDeletion, myDeletionRequest, requestDeletion, SUPPORT_MAIL, type DeletionRequest } from '../lib/accountDeletion';
import { tx } from '../i18n';

export function DeleteAccountCard() {
  const auth = useAuth();
  const [req, setReq] = useState<DeletionRequest | null | 'not-ready' | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void myDeletionRequest().then(setReq).catch(() => setReq(null));
  }, []);

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await requestDeletion(reason.trim());
      await auth.signOut();
    } catch {
      setError(tx('components.DeleteAccountCard.0') + SUPPORT_MAIL);
      setBusy(false);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await cancelDeletion();
      setReq(null);
    } catch {
      setError(tx('components.DeleteAccountCard.1'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <SectionHeader title={tx('components.DeleteAccountCard.2')} icon="trash" />
      <Card>
        {req === undefined ? null : req === 'not-ready' ? (
          <p className="ip-muted">
            {tx('components.DeleteAccountCard.3')}<a href={`mailto:${SUPPORT_MAIL}?subject=${encodeURIComponent(tx('components.DeleteAccountCard.4'))}`}>{SUPPORT_MAIL}</a>{tx('components.DeleteAccountCard.5')}
          </p>
        ) : req ? (
          <>
            <p><b>{tx('components.DeleteAccountCard.6')}</b>{' '}{tx('components.DeleteAccountCard.7')}</p>
            <p className="ip-muted">{tx('components.DeleteAccountCard.8')}</p>
            <Button variant="secondary" size="sm" disabled={busy} onClick={cancel}>{tx('components.DeleteAccountCard.9')}</Button>
          </>
        ) : !open ? (
          <>
            <p className="ip-muted">{tx('components.DeleteAccountCard.10')}</p>
            <Button variant="ghost" size="sm" icon="trash" onClick={() => setOpen(true)}>{tx('components.DeleteAccountCard.11')}</Button>
          </>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            <p><b>{tx('components.DeleteAccountCard.12')}</b></p>
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              <li>{tx('components.DeleteAccountCard.13')}{auth.session?.user.email}{tx('components.DeleteAccountCard.14')}</li>
              <li>{tx('components.DeleteAccountCard.15')}</li>
              <li>{tx('components.DeleteAccountCard.16')}</li>
              <li>{tx('components.DeleteAccountCard.17')}</li>
            </ul>
            <label className="ip-field">
              <span>{tx('components.DeleteAccountCard.18')}</span>
              <textarea value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} />
            </label>
            <label className="ip-field">
              <span>{tx('components.DeleteAccountCard.19', { word: tx('components.DeleteAccountCard.confirmWord') })}</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </label>
            {error && <p className="ip-error" role="alert">{error}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="primary" size="sm" disabled={busy || typed.trim() !== tx('components.DeleteAccountCard.confirmWord')} onClick={send}>{tx('components.DeleteAccountCard.20')}</Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => setOpen(false)}>{tx('components.DeleteAccountCard.21')}</Button>
            </div>
          </div>
        )}
        {req !== undefined && !open && error && <p className="ip-error" role="alert">{error}</p>}
      </Card>
    </section>
  );
}
