/**
 * A player's confidential professional file inside one club (spec section 9).
 * Notes belong to the club: they stay when the coach leaves, are visible to
 * club staff with "pro_notes" access, never to the player's parents, and
 * never to another club. The database decides who sees what.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BottomSheet } from '../components/shell';
import { Button, EmptyState, Tag } from '../components/ui';
import { Icon } from '../components/Icon';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import {
  addProNote,
  archiveProNote,
  clubError,
  listProNotes,
  proNoteKindLabel,
  proNotesLevel,
  updateProNote,
  type ProNote,
  type ProNoteKind,
} from '../lib/clubApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => clubError(e) ?? friendlyError(e);
const kinds = Object.keys(proNoteKindLabel) as ProNoteKind[];

export function ProNotesSheet({
  clubId,
  clubName,
  player,
  teamId,
  onClose,
}: {
  clubId: string;
  clubName: string;
  player: { id: string; name: string };
  teamId?: string | null;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const me = session?.user.id;
  const [level, setLevel] = useState<number | null>(null);
  const [notes, setNotes] = useState<ProNote[]>([]);
  const [kind, setKind] = useState<ProNoteKind>('note');
  const [body, setBody] = useState('');
  const [editing, setEditing] = useState<ProNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const l = await proNotesLevel(clubId, player.id);
      setLevel(l);
      setNotes(l > 0 ? await listProNotes(clubId, player.id) : []);
    } catch (e) {
      setError(errText(e));
    }
  }, [clubId, player.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    void run(async () => {
      if (editing) await updateProNote(editing.id, kind, body);
      else await addProNote({ clubId, playerId: player.id, kind, body, teamId });
      setBody('');
      setKind('note');
      setEditing(null);
    });
  };

  const canEdit = (n: ProNote) => (level ?? 0) >= 3 || ((level ?? 0) >= 2 && n.author_id === me);
  const canArchive = (n: ProNote) => (level ?? 0) >= 4 || ((level ?? 0) >= 2 && n.author_id === me);

  return (
    <BottomSheet open onClose={onClose} title={tx('screens.ProNotesSheet.0', { v0: player.name })}>
      <div className="ip-stack ip-stack--tight">
        <p className="ip-muted ip-club-hint">
          <Icon name="shield" size={14} />{' '}{tx('screens.ProNotesSheet.1')}{clubName}{tx('screens.ProNotesSheet.2')}
        </p>
        <Err error={error} />
        {level === null ? (
          <p className="ip-muted">{tx('screens.ProNotesSheet.3')}</p>
        ) : level === 0 ? (
          <EmptyState icon="shield" title={tx('screens.ProNotesSheet.4')} text={tx('screens.ProNotesSheet.5')} />
        ) : (
          <>
            {level >= 2 && (
              <form className="ip-stack ip-stack--tight" onSubmit={submit}>
                <Field label={tx('screens.ProNotesSheet.6')}>
                  <select className="ip-input" value={kind} onChange={(e) => setKind(e.target.value as ProNoteKind)}>
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {proNoteKindLabel[k]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={editing ? tx('screens.ProNotesSheet.7') : tx('screens.ProNotesSheet.8')}>
                  <textarea className="ip-input" rows={4} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
                </Field>
                <Button type="submit" variant="primary" disabled={busy || !body.trim()}>
                  {editing ? tx('screens.ProNotesSheet.9') : tx('screens.ProNotesSheet.10')}
                </Button>
                {editing && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(null);
                      setBody('');
                    }}
                  >
                    {tx('screens.ProNotesSheet.11')}
                  </Button>
                )}
              </form>
            )}
            {notes.length === 0 ? (
              <EmptyState icon="chat" title={tx('screens.ProNotesSheet.12')} text={tx('screens.ProNotesSheet.13')} />
            ) : (
              <ul className="ip-club-notes">
                {notes.map((n) => (
                  <li key={n.id}>
                    <div className="ip-club-tags">
                      <Tag tone="navy">{proNoteKindLabel[n.kind]}</Tag>
                      <span className="ip-list-row-sub">
                        {n.author_name} · {new Date(n.created_at).toLocaleDateString(intlLocale())}
                        {n.updated_at ? tx('screens.ProNotesSheet.14') : ''}
                      </span>
                    </div>
                    <p className="ip-club-note-body">{n.body}</p>
                    <div className="ip-club-tags">
                      {canEdit(n) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditing(n);
                            setKind(n.kind);
                            setBody(n.body);
                          }}
                        >
                          {tx('screens.ProNotesSheet.15')}
                        </Button>
                      )}
                      {canArchive(n) && (
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => archiveProNote(n.id))}>
                          {tx('screens.ProNotesSheet.16')}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
