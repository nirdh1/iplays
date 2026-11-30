import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthContext';

type Business = { id: string; name: string };
export function PrivateCoachScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setBusinesses([]);
    setError('');
    setLoading(true);
    if (!supabase || !userId) { setLoading(false); return; }
    void (async () => {
      try {
        const { data, error } = await supabase!.from('coaching_businesses').select('id,name').eq('owner_id', userId).order('created_at');
        if (error) throw error;
        if (active) setBusinesses(data ?? []);
      } catch { if (active) setError('לא ניתן לטעון את העסק כרגע. נסו שוב מאוחר יותר.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [userId]);
  async function createBusiness() {
    if (!supabase || !userId || !name.trim() || saving || loading || error) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.from('coaching_businesses').insert({ name: name.trim() }).select('id,name').single();
      if (error) throw error;
      setBusinesses(old => [...old, data]);
      setName('');
    } catch { setError('פתיחת העסק נכשלה. רעננו את המסך ונסו שוב.'); }
    finally { setSaving(false); }
  }
  return (
    <main dir="rtl" className="ip-app" style={{ padding: 24, maxWidth: 720, margin: '0 auto' }}>
      <a href="#home">חזרה ל-iPlays</a>
      <h1>העסק שלי</h1>
      <p>ניהול אימוני כדורגל אישיים וקבוצתיים</p>
      {!userId ? <p>יש להתחבר כדי לפתוח עסק.</p> : loading ? <p role="status">טוען...</p> : <>
        {error && <p role="alert">{error}</p>}
        {businesses.map(b => <section key={b.id} style={{ border: '1px solid currentColor', borderRadius: 12, padding: 16, marginBlock: 12 }}>
          <h2>{b.name}</h2>
          <p>העסק נפתח. ניהול מתאמנים, יומן וגבייה יתווספו בהמשך.</p>
        </section>)}
        {!error && <form onSubmit={e => { e.preventDefault(); void createBusiness(); }}>
          <label htmlFor="coaching-name">שם העסק</label>
          <input id="coaching-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} required style={{ display: 'block', width: '100%', marginBlock: 12, padding: 12 }} />
          <button type="submit" disabled={saving || !name.trim()}>{saving ? 'שומר...' : 'פתיחת עסק אימונים'}</button>
        </form>}
      </>}
    </main>
  );
}
