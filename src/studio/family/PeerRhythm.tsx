import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { peerRhythm, type Child, type PeerRhythm as Rhythm } from '../data';

const HIDE_KEY = 'iplays.studio.rhythm.hide';
/** Sunday of this week (Israel), as a key: "not now" hides the card until next week. */
function weekKey(player: string) {
  const d = new Date();
  d.setDate(d.getDate() - d.getDay());
  return `${player}:${d.toDateString()}`;
}
function hidden(player: string) {
  try {
    return localStorage.getItem(HIDE_KEY) === weekKey(player);
  } catch {
    return false;
  }
}
function hide(player: string) {
  try {
    localStorage.setItem(HIDE_KEY, weekKey(player));
  } catch {
    /* storage unavailable */
  }
}

const BAND: Record<string, string> = {
  top10: 'בין ה-10% שמתאמנים הכי הרבה בגיל',
  top25: 'ב-25% שמתאמנים הכי הרבה בגיל',
  top50: 'מתאמנים יותר מחצי מהשכבה',
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const times = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/**
 * The player's weekly rhythm next to what players of the same birth year usually do.
 * Real figures only from 30+ players (no names, ever); otherwise a recommendation, said as such.
 * Effort only (number of trainings), never ability or body. Encouraging, never shaming.
 */
export function PeerRhythmCard({ child, canBook }: { child: Child; canBook: boolean }) {
  const [r, setR] = useState<Rhythm | null>(null);
  const [off, setOff] = useState(() => hidden(child.player_id));
  useEffect(() => {
    setR(null);
    setOff(hidden(child.player_id));
    peerRhythm(child.player_id).then(setR).catch(() => setR(null));
  }, [child.player_id]);
  if (!r || off || !r.birth_year) return null;

  const target = r.typical_team + r.typical_extra;
  const mine = r.mine_team + r.mine_extra;
  const week = r.week_team + r.week_extra;
  const gap = Math.max(0, Math.ceil(target - mine - 0.25));
  const extraGap = r.typical_extra > 0 ? Math.max(0, Math.ceil(r.typical_extra - r.mine_extra - 0.25)) : 0;
  const ahead = mine > 0 && mine >= target - 0.25;
  const name = child.is_self ? '' : child.first_name;
  const typical = `${times(r.typical_team, 'אימון קבוצה אחד', 'אימוני קבוצה')}${r.typical_extra > 0 ? ` + ${times(r.typical_extra, 'אימון פרטי או נוסף', 'אימונים פרטיים או נוספים')}` : ''} בשבוע`;
  const pips = Math.max(target, week, 1);

  return (
    <section className="st-card st-rhythm" aria-label="הקצב מול בני הגיל" style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="st-tag gold"><Icon name="bolt" size={13} /> בני {r.birth_year}</span>
        <b style={{ flex: 1, fontSize: 16 }}>{name ? `הקצב של ${name} מול בני הגיל` : 'הקצב שלך מול בני הגיל'}</b>
        <button type="button" className="st-btn plain" style={{ minHeight: 32, padding: '0 6px', fontSize: 13 }}
          onClick={() => { hide(child.player_id); setOff(true); }}>הסתרה לשבוע</button>
      </div>

      <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.4 }}>
        {r.source === 'data'
          ? <>שחקנים בני {r.birth_year} עושים בדרך כלל <span style={{ color: 'var(--st-gold)' }}>{typical}</span></>
          : <>היעד המומלץ לגיל: <span style={{ color: 'var(--st-gold)' }}>{typical}</span></>}
      </div>
      {r.source === 'data' && r.extra_share != null && r.extra_share > 0 && (
        <span className="st-mut">{r.extra_share}% מהם מוסיפים אימון פרטי או אימון נוסף משלהם.</span>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: '8px 10px', alignItems: 'center' }}>
        <Bar label="קבוצה" color="var(--st-sky)" mine={r.mine_team} typical={r.typical_team} />
        <Bar label="פרטי ונוסף" color="var(--st-vio)" mine={r.mine_extra} typical={r.typical_extra} />
      </div>
      <span className="st-mut" style={{ fontSize: 12 }}>
        ממוצע לשבוע ב-4 השבועות האחרונים{name ? ` של ${name}` : ''}. הסימון הצהוב הוא {r.source === 'data' ? 'מה שבני הגיל עושים' : 'היעד המומלץ'}.
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="st-k">השבוע</span>
        <span style={{ display: 'flex', gap: 5 }} role="img" aria-label={`השבוע ${week} אימונים, ${r.week_done} כבר בוצעו`}>
          {Array.from({ length: pips }, (_, i) => (
            <span key={i} style={{
              width: 14, height: 14, borderRadius: 5,
              background: i < r.week_done ? 'var(--st-gold)' : i < week ? 'var(--st-gold-soft)' : 'rgba(255,255,255,.08)',
              border: i < week && i >= r.week_done ? '1px solid var(--st-gold)' : '1px solid transparent',
            }} />
          ))}
        </span>
        <span><b className="st-num" style={{ fontSize: 18 }}>{week}</b> <span className="st-mut">מתוך {target}</span></span>
        {week >= target && target > 0 && <span className="st-tag green"><Icon name="check" size={13} /> השבוע בקצב</span>}
        <span className="st-mut" style={{ fontSize: 12, flexBasis: '100%' }}>
          <span style={{ color: 'var(--st-gold)' }}>■</span> בוצע · <span style={{ color: 'var(--st-gold)' }}>□</span> מתוכנן ביומן
        </span>
      </div>

      {ahead ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Icon name="trophy" size={18} />
          <b>{name ? `${name} בקצב של השכבה ואפילו מעליו. כל הכבוד!` : 'בקצב של השכבה ואפילו מעליו. כל הכבוד!'}</b>
          {r.band && BAND[r.band] && <span className="st-tag gold">{BAND[r.band]}</span>}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          <b style={{ fontSize: 15 }}>
            {week >= target
              ? 'השבוע כבר בקצב. ככה כל שבוע, והממוצע יעלה.'
              : mine === 0
                ? 'כל אימון נספר. מתחילים השבוע?'
                : gap >= 2
                  ? `רוצים לעלות רמה? מתחילים מעוד אימון אחד בשבוע${extraGap > 0 ? ', למשל אימון פרטי' : ''}.`
                  : `רוצים לעלות רמה? עוד אימון אחד בשבוע${extraGap > 0 ? ', למשל אימון פרטי,' : ''} ${r.source === 'data' ? 'וזה הקצב של השכבה' : 'וזה היעד המומלץ'}.`}
          </b>
          <div className="st-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canBook && (
              <a className="st-btn" href="#open-sessions" onClick={(e) => { e.preventDefault(); document.getElementById('open-sessions')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                <Icon name="whistle" size={17} /> הרשמה לאימון פרטי
              </a>
            )}
            <a className={canBook ? 'st-btn line' : 'st-btn'} href="#studio/family/calendar">
              <Icon name="calendar" size={17} /> הוספת אימון ליומן
            </a>
          </div>
        </div>
      )}
      {r.source === 'data' && r.cohort != null && (
        <span className="st-mut" style={{ fontSize: 12 }}>
          לפי {r.cohort} שחקנים בני {r.birth_year} ב-iPlays, בלי שמות. נספרים אימונים בלבד, לא יכולות ולא מדדי גוף.
        </span>
      )}
    </section>
  );
}

/** mine vs. the typical figure: a filled bar for the player, a gold tick for the age group. */
function Bar({ label, color, mine, typical }: { label: string; color: string; mine: number; typical: number }) {
  const max = Math.max(mine, typical, 1) * 1.15;
  return (
    <>
      <span className="st-k" style={{ whiteSpace: 'nowrap' }}>{label}</span>
      <span style={{ position: 'relative', height: 12, borderRadius: 6, background: 'rgba(255,255,255,.07)' }}>
        <span style={{ position: 'absolute', insetInlineStart: 0, top: 0, bottom: 0, width: `${(mine / max) * 100}%`, borderRadius: 6, background: color }} />
        {typical > 0 && (
          <span style={{ position: 'absolute', insetInlineStart: `calc(${(typical / max) * 100}% - 1.5px)`, top: -4, bottom: -4, width: 3, borderRadius: 2, background: 'var(--st-gold)' }} />
        )}
      </span>
      <span className="st-num" style={{ fontSize: 16, whiteSpace: 'nowrap' }}>{fmt(mine)} <span className="st-mut" style={{ fontSize: 13 }}>/ {typical}</span></span>
    </>
  );
}
