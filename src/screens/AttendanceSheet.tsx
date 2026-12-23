/**
 * Attendance for one training or match. Everyone counts as coming unless a
 * parent reported otherwise; staff mark only the exceptions (or confirm).
 */
import { useCallback, useEffect, useState } from 'react';
import { BottomSheet } from '../components/shell';
import { Tag } from '../components/ui';
import { friendlyError } from '../lib/api';
import { reasonLabel, type AbsenceReason } from '../lib/coachApi';
import { eventAttendance, markAttendance, markLabel, matchError, type AttendanceRow, type EventKind, type MarkStatus } from '../lib/matchApi';
import { tx } from '../i18n';

const marks: MarkStatus[] = ['present', 'late', 'absent', 'excused'];

export function AttendanceSheet({ kind, eventId, title, onClose }: { kind: EventKind; eventId: string | null; title: string; onClose: () => void }) {
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!eventId) return;
    try {
      setRows(await eventAttendance(kind, eventId));
    } catch (e) {
      setError(matchError(e) ?? friendlyError(e));
    }
  }, [kind, eventId]);

  useEffect(() => {
    setRows(null);
    setError(null);
    void load();
  }, [load]);

  async function mark(r: AttendanceRow, status: MarkStatus) {
    if (!eventId) return;
    let minutes: number | null = null;
    if (status === 'late') {
      const v = prompt(tx('screens.AttendanceSheet.0'), String(r.reported_minutes_late ?? 10));
      if (v === null) return;
      minutes = Math.max(1, Math.min(180, Number(v) || 10));
    }
    try {
      await markAttendance(kind, eventId, r.player_id, r.status === status && status !== 'late' ? null : status, minutes);
      await load();
    } catch (e) {
      setError(matchError(e) ?? friendlyError(e));
    }
  }

  const count = (s: string) => rows?.filter((r) => r.effective === s).length ?? 0;

  return (
    <BottomSheet open={eventId !== null} onClose={onClose} title={title}>
      <div className="ip-form ip-form--sheet">
        {rows && (
          <p className="ip-muted">
            {count('coming') + count('present')}{' '}{tx('screens.AttendanceSheet.1')}{' '}{count('late')}{' '}{tx('screens.AttendanceSheet.2')}{' '}{count('absent') + count('excused')}{' '}{tx('screens.AttendanceSheet.3')}
          </p>
        )}
        <p className="ip-footnote">{tx('screens.AttendanceSheet.4')}</p>
        {error && <p className="ip-error" role="alert">{error}</p>}
        {rows === null ? (
          <p className="ip-muted">{tx('screens.AttendanceSheet.5')}</p>
        ) : rows.length === 0 ? (
          <p className="ip-muted">{tx('screens.AttendanceSheet.6')}</p>
        ) : (
          <ul className="ip-att-list">
            {rows.map((r) => (
              <li key={r.player_id} className={`ip-att is-${r.effective}`}>
                <div className="ip-att-who">
                  <span className="ip-roster-no">{r.shirt_number ?? '–'}</span>
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">
                      {r.first_name} {r.last_name}
                    </span>
                    <span className="ip-list-row-sub">
                      {r.expected !== 'coming'
                        ? tx('screens.AttendanceSheet.7', { v0: r.expected === 'late' ? tx('screens.AttendanceSheet.12', { v0: r.reported_minutes_late ? tx('screens.AttendanceSheet.14', { v0: r.reported_minutes_late }) : '' }) : tx('screens.AttendanceSheet.13'), v1: r.reason ? ` · ${reasonLabel[r.reason as AbsenceReason] ?? r.reason}` : '' })
                        : r.status
                          ? tx('screens.AttendanceSheet.8')
                          : tx('screens.AttendanceSheet.9')}
                    </span>
                  </span>
                  <Tag tone={r.effective === 'absent' ? 'live' : r.effective === 'late' || r.effective === 'excused' ? 'warning' : 'lime'}>
                    {markLabel[r.effective]}
                    {r.effective === 'late' && r.minutes_late ? tx('screens.AttendanceSheet.10', { v0: r.minutes_late }) : ''}
                  </Tag>
                </div>
                <div className="ip-att-marks" role="group" aria-label={tx('screens.AttendanceSheet.11', { v0: r.first_name })}>
                  {marks.map((m) => (
                    <button key={m} type="button" className={r.status === m ? 'is-on' : ''} onClick={() => void mark(r, m)}>
                      {markLabel[m]}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
}
