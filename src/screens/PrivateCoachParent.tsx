import { PrivateCoachDevelopment } from './PrivateCoachDevelopment';
import {useCallback,useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';
type Item={session_id:string;player_id:string;player_name:string;business_name:string;title:string;starts_at:string;ends_at:string;venue:string;capacity:number;booked:number;is_booked:boolean};
export function PrivateCoachParent(){
 const [items,setItems]=useState<Item[]>([]);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const load=useCallback(async()=>{
  if(!supabase)return;
  const {data,error}=await supabase.rpc('parent_coaching_sessions');
  if(error)throw error;
  setItems(data??[]);setLoaded(true);
 },[]);
 useEffect(()=>{void load().catch(()=>setError(tx('screens.PrivateCoachParent.0')));},[load]);
 async function book(s:Item){
  if(!supabase||busy)return;
  setBusy(true);setError('');
  try{
   const {error}=await supabase.rpc('set_coaching_booking',{p_session:s.session_id,p_player:s.player_id,p_book:!s.is_booked});
   if(error)throw error;
   await load();
  }catch{setError(tx('screens.PrivateCoachParent.1'));}finally{setBusy(false);}
 }
 return <main className="ip-app" dir={textDir()} style={{padding:24}}>
 <a href="#home">{tx('screens.PrivateCoachParent.2')}</a><h1>{tx('screens.PrivateCoachParent.3')}</h1>
 {error&&<p role="alert">{error}</p>}
 {!loaded&&!error&&<p>{tx('screens.PrivateCoachParent.4')}</p>}
 {loaded&&!items.length&&<p>{tx('screens.PrivateCoachParent.5')}</p>}
 {items.map(s=><article key={s.session_id+s.player_id} style={{border:'1px solid currentColor',borderRadius:12,padding:16,marginBlock:12}}>
 <h2>{s.title}</h2><p>{s.business_name} · {s.player_name}</p><p>{new Date(s.starts_at).toLocaleString(intlLocale())} · {s.venue}</p>
 <p>{s.booked}{' '}{tx('screens.PrivateCoachParent.6')}{' '}{s.capacity}{' '}{tx('screens.PrivateCoachParent.7')}{' '}{s.is_booked?tx('screens.PrivateCoachParent.8'):s.booked>=s.capacity?tx('screens.PrivateCoachParent.9'):tx('screens.PrivateCoachParent.10', { v0: Math.max(0,s.capacity-s.booked) })}</p>
 <progress aria-label={tx('screens.PrivateCoachParent.11')} value={s.booked} max={s.capacity} style={{width:'100%'}} />
 <p>{tx('screens.PrivateCoachParent.12')}</p>
 <a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(s.venue)} target="_blank" rel="noreferrer">{tx('screens.PrivateCoachParent.13')}</a>
 <button type="button" disabled={busy||(!s.is_booked&&s.booked>=s.capacity)} onClick={()=>void book(s)}>{s.is_booked?tx('screens.PrivateCoachParent.14'):s.booked>=s.capacity?tx('screens.PrivateCoachParent.9'):tx('screens.PrivateCoachParent.15')}</button>
 </article>)}<PrivateCoachDevelopment /></main>;
}
