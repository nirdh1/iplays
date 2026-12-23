import { useEffect,useState } from 'react';
import { supabase } from '../lib/supabase';
import { intlLocale } from '../i18n/format';
type Group={id:string;name:string};
type Session={id:string;title:string;starts_at:string;ends_at:string;venue:string;capacity:number;status?:string};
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
  void Promise.all([supabase.from('coaching_groups').select('id,name').eq('business_id',businessId),supabase.from('coaching_sessions').select('id,title,starts_at,ends_at,venue,capacity,status').eq('business_id',businessId).order('starts_at')]).then(([g,s])=>{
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
   const {data,error}=await supabase.from('coaching_sessions').insert({business_id:businessId,group_id:group||null,title:title.trim(),starts_at:a.toISOString(),ends_at:b.toISOString(),venue:venue.trim(),capacity}).select('id,title,starts_at,ends_at,venue,capacity,status').single();
   if(error)throw error;
   setSessions(old=>[...old,data].sort((x,y)=>x.starts_at.localeCompare(y.starts_at)));setTitle('');
  }catch{setError('שמירת האימון נכשלה');}finally{setBusy(false);}
 }
 return <section dir="rtl">
 <h3>קבוצות אימון</h3>
 {groups.map(g=><GroupMembers key={g.id} group={g} businessId={businessId}/>)}
 <form onSubmit={e=>{e.preventDefault();void addGroup();}}>
 <label>שם קבוצה <input required maxLength={120} value={groupName} onChange={e=>setGroupName(e.target.value)}/></label>
 <button disabled={!ready||busy}>הוספת קבוצה</button></form>
 <h3>יומן אימונים</h3>
 {sessions.map(s=><article key={s.id}><strong>{s.title}</strong><p>{new Date(s.starts_at).toLocaleString(intlLocale())} – {new Date(s.ends_at).toLocaleTimeString(intlLocale())} · {s.venue} · עד {s.capacity} משתתפים</p>{s.status==='cancelled'?<p role="status">האימון בוטל</p>:<><a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.venue)} target="_blank" rel="noreferrer">מיקום במפה</a><Attendance sessionId={s.id}/><CancelSession sessionId={s.id} onDone={()=>setSessions(old=>old.map(x=>x.id===s.id?{...x,status:'cancelled'}:x))}/></>}</article>)}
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

type Person={player_id:string;first_name:string;last_name:string};
function GroupMembers({group,businessId}:{group:Group;businessId:string}){
 const [people,setPeople]=useState<Person[]>([]);
 const [members,setMembers]=useState<string[]>([]);
 const [selected,setSelected]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  let active=true;if(!supabase)return;
  void Promise.all([supabase.rpc('coaching_roster',{p_business:businessId}),supabase.from('coaching_group_members').select('player_id').eq('group_id',group.id)]).then(([p,m])=>{
   if(!active)return;if(p.error||m.error){setError('טעינת הקבוצה נכשלה');return;}
   setPeople(p.data??[]);setMembers((m.data??[]).map(x=>x.player_id));
  });return()=>{active=false;};
 },[businessId,group.id]);
 async function add(){
  if(!supabase||!selected||busy)return;setBusy(true);
  try{const {error}=await supabase.from('coaching_group_members').insert({group_id:group.id,business_id:businessId,player_id:selected});if(error)throw error;setMembers(old=>[...old,selected]);setSelected('');}catch{setError('השיוך נכשל');}finally{setBusy(false);}
 }
 return <div><strong>{group.name}</strong><p>{people.filter(p=>members.includes(p.player_id)).map(p=>p.first_name+' '+p.last_name).join(', ')||'אין מתאמנים משויכים'}</p><select aria-label="מתאמן לשיוך" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">בחירת מתאמן</option>{people.filter(p=>!members.includes(p.player_id)).map(p=><option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}</select><button type="button" disabled={!selected||busy} onClick={()=>void add()}>שיוך לקבוצה</button>{error&&<p role="alert">{error}</p>}</div>;
}
type AttendanceRow={player_id:string;player_name:string;attendance:string};
function Attendance({sessionId}:{sessionId:string}){
 const [rows,setRows]=useState<AttendanceRow[]>([]);
 const [open,setOpen]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 async function load(){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {data,error}=await supabase.rpc('coaching_attendance',{p_session:sessionId});if(error)throw error;setRows(data??[]);setOpen(true);}catch{setError('טעינת נוכחות נכשלה');}finally{setBusy(false);}
 }
 async function mark(id:string,status:string){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {error}=await supabase.rpc('set_coaching_attendance',{p_session:sessionId,p_player:id,p_status:status});if(error)throw error;setRows(old=>old.map(r=>r.player_id===id?{...r,attendance:status}:r));}catch{setError('עדכון נוכחות נכשל');}finally{setBusy(false);}
 }
 return <div><button type="button" disabled={busy} onClick={()=>void load()}>רשימת נוכחות</button>{open&&(!rows.length?<p>אין נרשמים</p>:rows.map(r=><label key={r.player_id} style={{display:'block'}}>{r.player_name}<select disabled={busy} value={r.attendance} onChange={e=>void mark(r.player_id,e.target.value)}><option value="pending">טרם סומן</option><option value="present">הגיע</option><option value="late">איחר</option><option value="absent">לא הגיע</option></select></label>))}{error&&<p role="alert">{error}</p>}</div>;
}

/** Cancels a session for everyone booked (they get a notification). Two taps, no browser dialog. */
function CancelSession({sessionId,onDone}:{sessionId:string;onDone:()=>void}){
 const [open,setOpen]=useState(false);
 const [reason,setReason]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function cancel(){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {error}=await supabase.rpc('cancel_coaching_session',{p_session:sessionId,p_reason:reason.trim()});if(error)throw error;onDone();}catch{setError('ביטול האימון נכשל');}finally{setBusy(false);}
 }
 if(!open)return <button type="button" onClick={()=>setOpen(true)}>ביטול האימון</button>;
 return <div><label>סיבה (תישלח לנרשמים) <input maxLength={120} value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>void cancel()}>אישור ביטול</button><button type="button" disabled={busy} onClick={()=>setOpen(false)}>חזרה</button>{error&&<p role="alert">{error}</p>}</div>;
}
