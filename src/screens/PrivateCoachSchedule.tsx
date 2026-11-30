import { useEffect,useState } from 'react';
import { supabase } from '../lib/supabase';
type Group={id:string;name:string};
type Session={id:string;title:string;starts_at:string;ends_at:string;venue:string;capacity:number};
export function PrivateCoachSchedule({businessId}:{businessId:string}){
 const [groups,setGroups]=useState<Group[]>([]);
 const [sessions,setSessions]=useState<Session[]>([]);
 const [groupName,setGroupName]=useState('');
 const [group,setGroup]=useState('');
 const [title,setTitle]=useState('');
 const [start,setStart]=useState('');
 const [end,setEnd]=useState('');
 const [venue,setVenue]=useState('');
 const [capacity,setCapacity]=useState(1);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let active=true;
  if(!supabase)return;
  void Promise.all([supabase.from('coaching_groups').select('id,name').eq('business_id',businessId),supabase.from('coaching_sessions').select('id,title,starts_at,ends_at,venue,capacity').eq('business_id',businessId).order('starts_at')]).then(([g,s])=>{
   if(!active)return;
   if(g.error||s.error){setError('לא ניתן לטעון את יומן האימונים');return;}
   setGroups(g.data??[]);setSessions(s.data??[]);setReady(true);
  });
  return()=>{active=false;};
 },[businessId]);
 async function addGroup(){
  if(!supabase||busy||!ready||!groupName.trim())return;
  setBusy(true);setError('');
  try{
   const {data,error}=await supabase.from('coaching_groups').insert({business_id:businessId,name:groupName.trim()}).select('id,name').single();
   if(error)throw error;
   setGroups(old=>[...old,data]);setGroupName('');
  }catch{setError('יצירת הקבוצה נכשלה');}finally{setBusy(false);}
 }
 async function addSession(){
  if(!supabase||busy||!ready)return;
  setBusy(true);setError('');
  try{
   const a=new Date(start),b=new Date(end);
   if(!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||b<=a||!title.trim()||!venue.trim()||!Number.isInteger(capacity)||capacity<1||capacity>200){setError('יש למלא פרטים תקינים ושעת סיום אחרי ההתחלה');return;}
   const {data,error}=await supabase.from('coaching_sessions').insert({business_id:businessId,group_id:group||null,title:title.trim(),starts_at:a.toISOString(),ends_at:b.toISOString(),venue:venue.trim(),capacity}).select('id,title,starts_at,ends_at,venue,capacity').single();
   if(error)throw error;
   setSessions(old=>[...old,data].sort((x,y)=>x.starts_at.localeCompare(y.starts_at)));setTitle('');
  }catch{setError('שמירת האימון נכשלה');}finally{setBusy(false);}
 }
 return <section dir="rtl">
 <h3>קבוצות אימון</h3>
 {groups.map(g=><p key={g.id}>{g.name}</p>)}
 <form onSubmit={e=>{e.preventDefault();void addGroup();}}>
 <label>שם קבוצה <input required maxLength={120} value={groupName} onChange={e=>setGroupName(e.target.value)}/></label>
 <button disabled={!ready||busy}>הוספת קבוצה</button></form>
 <h3>יומן אימונים</h3>
 {sessions.map(s=><article key={s.id}><strong>{s.title}</strong><p>{new Date(s.starts_at).toLocaleString('he-IL')} – {new Date(s.ends_at).toLocaleTimeString('he-IL')} · {s.venue} · עד {s.capacity} משתתפים</p><a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.venue)} target="_blank" rel="noreferrer">מיקום במפה</a></article>)}
 <form onSubmit={e=>{e.preventDefault();void addSession();}} style={{display:'grid',gap:8}}>
 <label>שם האימון <input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label>קבוצה <select value={group} onChange={e=>setGroup(e.target.value)}><option value="">ללא קבוצה קבועה</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
 <label>התחלה <input required type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label>
 <label>סיום <input required type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label>מגרש וכתובת <input required maxLength={250} value={venue} onChange={e=>setVenue(e.target.value)}/></label>
 <label>מספר משתתפים מרבי <input required type="number" min={1} max={200} value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label>
 <button disabled={!ready||busy}>יצירת אימון</button></form>
 {error&&<p role="alert">{error}</p>}
 </section>;
}
