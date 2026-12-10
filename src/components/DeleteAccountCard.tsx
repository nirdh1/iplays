/**
 * "מחיקת חשבון" on the user's own details page (#me and #studio/me). Asking signs the user out;
 * signing in again shows the open request with a button to cancel it.
 */
import { useEffect, useState } from 'react';
import { Button, Card, SectionHeader } from './ui';
import { useAuth } from '../auth/AuthContext';
import { cancelDeletion, myDeletionRequest, requestDeletion, SUPPORT_MAIL, type DeletionRequest } from '../lib/accountDeletion';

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
      setError('שליחת הבקשה נכשלה. נסו שוב, או כתבו לנו ל-' + SUPPORT_MAIL);
      setBusy(false);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await cancelDeletion();
      setReq(null);
    } catch {
      setError('הביטול נכשל. נסו שוב.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <SectionHeader title="מחיקת חשבון" icon="trash" />
      <Card>
        {req === undefined ? null : req === 'not-ready' ? (
          <p className="ip-muted">
            כדי למחוק את החשבון כתבו לנו מהמייל של החשבון ל-<a href={`mailto:${SUPPORT_MAIL}?subject=${encodeURIComponent('מחיקת חשבון iPlays')}`}>{SUPPORT_MAIL}</a>. נמחק תוך 30 יום.
          </p>
        ) : req ? (
          <>
            <p><b>ביקשת למחוק את החשבון.</b> הבקשה תטופל תוך 30 יום, ואז החשבון והמידע שקשור אליו יימחקו.</p>
            <p className="ip-muted">התחרטת? אפשר לבטל עד שהמחיקה בוצעה.</p>
            <Button variant="secondary" size="sm" disabled={busy} onClick={cancel}>ביטול בקשת המחיקה</Button>
          </>
        ) : !open ? (
          <>
            <p className="ip-muted">מחיקת החשבון מוחקת את פרטי הכניסה שלך ואת המידע האישי שקשור אליך. אי אפשר לשחזר אותו אחר כך.</p>
            <Button variant="ghost" size="sm" icon="trash" onClick={() => setOpen(true)}>מחיקת החשבון שלי</Button>
          </>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            <p><b>מה יקרה:</b></p>
            <ul style={{ margin: 0, paddingInlineStart: 18 }}>
              <li>החשבון שלך ({auth.session?.user.email}) והמידע האישי שלך יימחקו תוך 30 יום.</li>
              <li>אם יש לך עסק אימונים עם מתאמנים, נחזור אליך לפני המחיקה כדי לסגור אותו כמו שצריך.</li>
              <li>תשלומים ורישומים שהמאמן צריך לשמור לפי חוק יכולים להישאר אצלו בלי פרטי הכניסה שלך.</li>
              <li>מרגע הבקשה תצא מהחשבון. עד המחיקה אפשר להיכנס ולבטל.</li>
            </ul>
            <label className="ip-field">
              <span>למה את/ה עוזב/ת? (לא חובה)</span>
              <textarea value={reason} maxLength={500} rows={2} onChange={(e) => setReason(e.target.value)} />
            </label>
            <label className="ip-field">
              <span>כדי לאשר, הקלידו: מחק</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </label>
            {error && <p className="ip-error" role="alert">{error}</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="primary" size="sm" disabled={busy || typed.trim() !== 'מחק'} onClick={send}>מחיקת החשבון</Button>
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => setOpen(false)}>חזרה</Button>
            </div>
          </div>
        )}
        {req !== undefined && !open && error && <p className="ip-error" role="alert">{error}</p>}
      </Card>
    </section>
  );
}
