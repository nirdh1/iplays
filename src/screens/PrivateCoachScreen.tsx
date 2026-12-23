import { PrivateCoachDevelopment } from './PrivateCoachDevelopment';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/AuthContext';
import { PrivateCoachSchedule } from './PrivateCoachSchedule';
import { siteBase } from '../lib/native';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';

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
      } catch { if (active) setError(tx('screens.PrivateCoachScreen.0')); }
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
    } catch { setError(tx('screens.PrivateCoachScreen.1')); }
    finally { setSaving(false); }
  }
  return (
    <main dir={textDir()} className="ip-app" style={{ padding: 24, maxWidth: 720, margin: '0 auto' }}>
      <a href="#home">{tx('screens.PrivateCoachScreen.2')}</a>
      <h1>{tx('screens.PrivateCoachScreen.3')}</h1>
      <p>{tx('screens.PrivateCoachScreen.4')}</p>
      {!userId ? <p>{tx('screens.PrivateCoachScreen.5')}</p> : loading ? <p role="status">{tx('screens.PrivateCoachScreen.6')}</p> : <>
        {error && <p role="alert">{error}</p>}
        {businesses.map(b => <section key={b.id} style={{ border: '1px solid currentColor', borderRadius: 12, padding: 16, marginBlock: 12 }}>
          <h2>{b.name}</h2>
          <CoachingRoster businessId={b.id} />
          <PrivateCoachSchedule businessId={b.id} />
          <PrivateCoachDevelopment businessId={b.id} />
        </section>)}
        {!error && <form onSubmit={e => { e.preventDefault(); void createBusiness(); }}>
          <label htmlFor="coaching-name">{tx('screens.PrivateCoachScreen.7')}</label>
          <input id="coaching-name" value={name} onChange={e => setName(e.target.value)} maxLength={120} required style={{ display: 'block', width: '100%', marginBlock: 12, padding: 12 }} />
          <button type="submit" disabled={saving || !name.trim()}>{saving ? tx('screens.PrivateCoachScreen.8') : tx('screens.PrivateCoachScreen.9')}</button>
        </form>}
      </>}
    </main>
  );
}

type Trainee = { player_id: string; first_name: string; last_name: string };
function CoachingRoster({ businessId }: { businessId: string }) {
 const [players,setPlayers] = useState<Trainee[]>([]);
 const [loaded,setLoaded] = useState(false);
 const [error,setError] = useState('');
 const [link,setLink] = useState('');
 const [busy,setBusy] = useState(false);
 useEffect(() => {
   let active = true;
   setLoaded(false);
   if (!supabase) return;
   void supabase.rpc('coaching_roster',{p_business:businessId}).then(({data,error})=>{
     if (!active) return;
     if (error) setError(tx('screens.PrivateCoachScreen.10'));
     else {setPlayers(data ?? []);setLoaded(true);}
   });
   return ()=>{active=false;};
 },[businessId]);
 async function invite() {
   if (!supabase || busy) return;
   setBusy(true);setError('');
   try {
     const {data,error}=await supabase.rpc('create_coaching_invite',{p_business:businessId});
     if(error || !data) throw error;
     setLink(siteBase()+'#private-coach/join/'+data);
   } catch {setError(tx('screens.PrivateCoachScreen.11'));} finally {setBusy(false);}
 }
 return <div>
   <h3>{tx('screens.PrivateCoachScreen.12')}{' '}{loaded ? '· '+players.length : ''}</h3>
   {loaded && players.length===0 && <p>{tx('screens.PrivateCoachScreen.13')}</p>}
   {players.map(p=><p key={p.player_id}>{p.first_name} {p.last_name}</p>)}
   {error && <p role="alert">{error}</p>}
   <button type="button" disabled={busy} onClick={()=>void invite()}>{tx('screens.PrivateCoachScreen.14')}</button>
   {link && <p><label>{tx('screens.PrivateCoachScreen.15')}<input readOnly value={link} onFocus={e=>e.target.select()} style={{width:'100%'}} /></label></p>}
 </div>;
}
