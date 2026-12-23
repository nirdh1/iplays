import { useEffect,useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearPendingCoachInvite } from '../lib/coachInvite';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';
type Child = {player_id:string;first_name:string;last_name:string;is_self:boolean};
export function PrivateCoachJoin({token}:{token:string}) {
 const [children,setChildren]=useState<Child[]>([]);
 const [business,setBusiness]=useState('');
 const [child,setChild]=useState('');
 const [status,setStatus]=useState(tx('screens.PrivateCoachJoin.0'));
 const [busy,setBusy]=useState(false);
 const [done,setDone]=useState(false);
 useEffect(()=>{
  let active=true;
  if(!supabase)return;
  void Promise.all([supabase.rpc('coaching_invite_name',{p_token:token}),supabase.rpc('my_children')]).then(([b,c])=>{
   if(!active)return;
   if(b.error||c.error||!b.data){if(!b.error&&!b.data)clearPendingCoachInvite();setStatus(tx('screens.PrivateCoachJoin.1'));return;}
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
   clearPendingCoachInvite();setDone(true);setStatus(tx('screens.PrivateCoachJoin.2'));
  }catch{setStatus(tx('screens.PrivateCoachJoin.3'));}
  finally{setBusy(false);}
 }
 return <main dir={textDir()} className="ip-app" style={{padding:24}}>
 <a href="#home" onClick={()=>clearPendingCoachInvite()}>{tx('screens.PrivateCoachJoin.4')}</a><h1>{tx('screens.PrivateCoachJoin.5')}</h1>
 {business&&!done&&<><h2>{business}</h2><p>{tx('screens.PrivateCoachJoin.6')}</p>
 <label>{tx('screens.PrivateCoachJoin.7')}<select value={child} onChange={e=>setChild(e.target.value)}><option value="">{tx('screens.PrivateCoachJoin.8')}</option>{children.map(c=><option key={c.player_id} value={c.player_id}>{c.is_self?tx('screens.PrivateCoachJoin.9')+c.first_name+')':c.first_name+' '+c.last_name}</option>)}</select></label>
 {!children.length&&<p>{tx('screens.PrivateCoachJoin.10')}</p>}
 <button disabled={!child||busy} onClick={()=>void accept()}>{tx('screens.PrivateCoachJoin.11')}</button></>}
 <p role="status">{status}</p></main>;
}
