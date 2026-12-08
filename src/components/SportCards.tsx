/** Two sport cards (football / basketball): a required choice at sign-up and in the coach setup. */
import { Icon } from './Icon';
import { COACH_SPORTS, type CoachSport } from '../lib/coachSports';

export function SportCards({ value, onChange }: { value: CoachSport | null; onChange: (s: CoachSport) => void }) {
  return (
    <div className="ip-sportcards" role="radiogroup" aria-label="ענף ספורט">
      {COACH_SPORTS.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} className={value === s.id ? 'on' : ''} onClick={() => onChange(s.id)}>
          <span className={`ball ${s.id}`}><Icon name={s.icon} size={34} strokeWidth={1.8} /></span>
          <b>{s.label}</b>
          <small>{s.hint}</small>
        </button>
      ))}
    </div>
  );
}
