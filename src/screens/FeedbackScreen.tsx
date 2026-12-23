/**
 * #feedback — "צור קשר / דיווח על תקלה / הצעת ייעול". A short form that goes
 * to the platform admins (bell + Super Admin panel), and the user's own past
 * messages with the admins' replies.
 */
import { useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, SectionHeader, Segmented, Tag } from '../components/ui';
import { Field, Err } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import { timeAgo } from '../lib/inbox';
import { feedbackError, kindLabel, myFeedback, statusLabel, submitFeedback, supportEmail, type FeedbackKind, type MyFeedback } from '../lib/feedbackApi';
import '../theme/coach.css';
import '../theme/club.css';
import { tx } from '../i18n';

const kinds: { id: FeedbackKind; label: string }[] = [
  { id: 'bug', label: tx('screens.FeedbackScreen.0') },
  { id: 'suggestion', label: tx('screens.FeedbackScreen.1') },
  { id: 'contact', label: tx('screens.FeedbackScreen.2') },
];

const placeholder: Record<FeedbackKind, string> = {
  bug: tx('screens.FeedbackScreen.3'),
  suggestion: tx('screens.FeedbackScreen.4'),
  contact: tx('screens.FeedbackScreen.5'),
};

export function FeedbackScreen({ onBack }: { onBack: () => void }) {
  const auth = useAuth();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [mine, setMine] = useState<MyFeedback[]>([]);

  const load = () => myFeedback().then(setMine, () => setMine([]));
  useEffect(() => {
    if (auth.session) void load();
  }, [auth.session]);

  async function send() {
    setError(null);
    if (!message.trim()) {
      setError(tx('screens.FeedbackScreen.6'));
      return;
    }
    if (link.trim() && !/^https?:\/\//i.test(link.trim())) {
      setError(tx('screens.FeedbackScreen.7'));
      return;
    }
    setBusy(true);
    try {
      await submitFeedback({ kind, message, link });
      setSent(true);
      setMessage('');
      setLink('');
      void load();
    } catch (e) {
      setError(feedbackError(e) ?? friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const mailto = supportEmail ? `mailto:${supportEmail}?subject=${encodeURIComponent(`iPlays · ${kindLabel[kind]}`)}` : '';

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.FeedbackScreen.8')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.FeedbackScreen.2')}</h1>
        <span />
      </div>

      {!auth.session ? (
        <Card>
          <p className="ip-muted">{tx('screens.FeedbackScreen.9')}</p>
          <div className="ip-btn-row">
            {auth.enabled && (
              <Button variant="primary" size="sm" onClick={() => auth.setDemo(false)}>
                {tx('screens.FeedbackScreen.10')}
              </Button>
            )}
            {mailto && (
              <a className="ip-btn ip-btn--secondary ip-btn--sm" href={mailto}>
                <span>{tx('screens.FeedbackScreen.11')}</span>
              </a>
            )}
          </div>
        </Card>
      ) : (
        <section>
          <SectionHeader title={tx('screens.FeedbackScreen.12')} icon="chat" />
          <Card>
            {sent ? (
              <div className="ip-form">
                <p className="ip-success" role="status">
                  {tx('screens.FeedbackScreen.13')}
                </p>
                <Button variant="secondary" size="sm" onClick={() => setSent(false)}>
                  {tx('screens.FeedbackScreen.14')}
                </Button>
              </div>
            ) : (
              <div className="ip-form">
                <Segmented items={kinds} value={kind} onChange={setKind} label={tx('screens.FeedbackScreen.15')} />
                <Field label={tx('screens.FeedbackScreen.16')}>
                  <textarea className="ip-input ip-textarea" rows={5} maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={placeholder[kind]} />
                </Field>
                {kind === 'bug' && (
                  <Field label={tx('screens.FeedbackScreen.17')}>
                    <input className="ip-input" type="url" dir="ltr" inputMode="url" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" />
                  </Field>
                )}
                <p className="ip-footnote">{tx('screens.FeedbackScreen.18')}</p>
                <Err error={error} />
                <Button variant="primary" block icon="check" disabled={busy} onClick={() => void send()}>
                  {busy ? tx('screens.FeedbackScreen.19') : tx('screens.FeedbackScreen.20')}
                </Button>
                {mailto && (
                  <p className="ip-footnote">
                    {tx('screens.FeedbackScreen.21')}{' '}<a href={mailto} dir="ltr">{supportEmail}</a>
                  </p>
                )}
              </div>
            )}
          </Card>
        </section>
      )}

      {mine.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.FeedbackScreen.22')} icon="clock" />
          <Card padded={false}>
            <ul className="ip-feedback-list">
              {mine.map((f) => (
                <li key={f.id} className="ip-feedback-item">
                  <div className="ip-feedback-head">
                    <Tag tone={f.kind === 'bug' ? 'warning' : f.kind === 'suggestion' ? 'lime' : 'blue'}>{kindLabel[f.kind]}</Tag>
                    <Tag tone={f.status === 'done' ? 'navy' : 'neutral'}>{statusLabel[f.status]}</Tag>
                    <time className="ip-muted" dateTime={f.created_at}>
                      {timeAgo(f.created_at)}
                    </time>
                  </div>
                  <p className="ip-feedback-text">{f.message}</p>
                  {f.admin_reply && (
                    <div className="ip-feedback-reply">
                      <strong>{tx('screens.FeedbackScreen.23')}</strong>
                      <p className="ip-feedback-text">{f.admin_reply}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
