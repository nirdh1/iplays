import { useEffect,useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearPendingCoachInvite } from '../lib/coachInvite';
type Child = {player_id:string;first_name:string;last_name:string;is_self:boolean};
export function PrivateCoachJoin({token}:{token:string}) {
 const [children,setChildren]=useState<Child[]>([]);
 const [business,setBusiness]=useState('');
 const [child,setChild]=useState('');
 const [status,setStatus]=useState('טוען הזמנה...');
 const [busy,setBusy]=useState(false);
 const [done,setDone]=useState(false);
 useEffect(()=>{
  let active=true;
  if(!supabase)return;
  void Promise.all([supabase.rpc('coaching_invite_name',{p_token:token}),supabase.rpc('my_children')]).then(([b,c])=>{
   if(!active)return;
   if(b.error||c.error||!b.data){if(!b.error&&!b.data)clearPendingCoachInvite();setStatus('ההזמנה אינה זמינה או שפג תוקפה.');return;}
   setBusiness(b.data);setChildren(c.data??[]);setStatus('');
  });
  return()=>{active=false;};
 },[token]);
 async function accept(){
  if(!supabase||!child||busy||done)return;
  setBusy(true);
  try{
   const {error}=await supabase.rpc('accept_coaching_invite',{p_token:token,p_player:child});
   if(error)throw error;
   clearPendingCoachInvite();setDone(true);setStatus('השיוך אושר בהצלחה.');
  }catch{setStatus('לא ניתן לאשר את השיוך. יש לוודא שאתם הורי הילד ושההזמנה בתוקף.');}
  finally{setBusy(false);}
 }
 return <main dir="rtl" className="ip-app" style={{padding:24}}>
 <a href="#home" onClick={()=>clearPendingCoachInvite()}>חזרה לבית</a><h1>הצטרפות לאימונים אישיים</h1>
 {business&&!done&&<><h2>{business}</h2><p>באישור זה תאפשרו למאמן לראות את שם הילד ברשימת המתאמנים שלו.</p>
 <label>מי מצטרף<select value={child} onChange={e=>setChild(e.target.value)}><option value="">בחרו ילד</option>{children.map(c=><option key={c.player_id} value={c.player_id}>{c.is_self?'אני ('+c.first_name+')':c.first_name+' '+c.last_name}</option>)}</select></label>
 {!children.length&&<p>לא נמצא פרופיל ילד. יש ליצור או לשייך פרופיל דרך החשבון המשפחתי.</p>}
 <button disabled={!child||busy} onClick={()=>void accept()}>אישור הצטרפות</button></>}
 <p role="status">{status}</p></main>;
}
