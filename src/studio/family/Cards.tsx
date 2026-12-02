import { useEffect, useState } from 'react';
import { familyAccount, money, type FamilyAccount } from '../data';

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('he-IL');

/** Punch cards and balance with each coach, as the coach recorded them. Hidden when there is nothing. */
export function FamilyCards({ playerId }: { playerId: string }) {
  const [list, setList] = useState<FamilyAccount[]>([]);
  useEffect(() => {
    familyAccount(playerId).then(setList).catch(() => setList([]));
  }, [playerId]);
  if (!list.length) return null;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <b style={{ fontSize: 16 }}>כרטיסייה ותשלומים</b>
      {list.map((a) => (
        <div key={a.business_name} className="st-row" style={{ alignItems: 'center' }}>
          <span className="grow" style={{ display: 'grid', gap: 2 }}>
            <b>{a.business_name}</b>
            <span className="st-mut">
              {a.cards_open > 0
                ? <>נשארו <b className="st-num" style={{ color: 'var(--st-ink)' }}>{a.sessions_left}</b>{a.card_total && a.cards_open === 1 ? ` מתוך ${a.card_total}` : ''} אימונים{a.next_expiry ? ` · עד ${dayLabel(a.next_expiry)}` : ''}</>
                : 'אין כרטיסייה פעילה'}
            </span>
          </span>
          {a.balance >= 0.5 ? <span className="st-tag red">לתשלום <bdi dir="ltr">{money(a.balance)}</bdi></span>
            : a.balance <= -0.5 ? <span className="st-tag sky">זכות <bdi dir="ltr">{money(-a.balance)}</bdi></span>
            : <span className="st-tag sky">הכל שולם</span>}
        </div>
      ))}
      <small className="st-mut">לפי מה שהמאמן רשם. התשלום עצמו נעשה ישירות מול המאמן.</small>
    </section>
  );
}
