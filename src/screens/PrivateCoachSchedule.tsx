import { useEffect,useState } from 'react';
import { supabase } from '../lib/supabase';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';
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
   if(g.error||s.error){setError(tx('screens.PrivateCoachSchedule.0'));return;}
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
  }catch{setError(tx('screens.PrivateCoachSchedule.1'));}finally{setBusy(false);}
 }
 async function addSession(){
  if(!supabase||busy||!ready)return;
  setBusy(true);setError('');
  try{
   const a=new Date(start),b=new Date(end);
   if(!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||b<=a||!title.trim()||!venue.trim()||!Number.isInteger(capacity)||capacity<1||capacity>200){setError(tx('screens.PrivateCoachSchedule.2'));return;}
   const {data,error}=await supabase.from('coaching_sessions').insert({business_id:businessId,group_id:group||null,title:title.trim(),starts_at:a.toISOString(),ends_at:b.toISOString(),venue:venue.trim(),capacity}).select('id,title,starts_at,ends_at,venue,capacity,status').single();
   if(error)throw error;
   setSessions(old=>[...old,data].sort((x,y)=>x.starts_at.localeCompare(y.starts_at)));setTitle('');
  }catch{setError(tx('screens.PrivateCoachSchedule.3'));}finally{setBusy(false);}
 }
 return <section dir={textDir()}>
 <h3>{tx('screens.PrivateCoachSchedule.4')}</h3>
 {groups.map(g=><GroupMembers key={g.id} group={g} businessId={businessId}/>)}
 <form onSubmit={e=>{e.preventDefault();void addGroup();}}>
 <label>{tx('screens.PrivateCoachSchedule.5')}{' '}<input required maxLength={120} value={groupName} onChange={e=>setGroupName(e.target.value)}/></label>
 <button disabled={!ready||busy}>{tx('screens.PrivateCoachSchedule.6')}</button></form>
 <h3>{tx('screens.PrivateCoachSchedule.7')}</h3>
 {sessions.map(s=><article key={s.id}><strong>{s.title}</strong><p>{new Date(s.starts_at).toLocaleString(intlLocale())} – {new Date(s.ends_at).toLocaleTimeString(intlLocale())} · {s.venue}{' '}{tx('screens.PrivateCoachSchedule.8')}{' '}{s.capacity}{' '}{tx('screens.PrivateCoachSchedule.9')}</p>{s.status==='cancelled'?<p role="status">{tx('screens.PrivateCoachSchedule.10')}</p>:<><a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(s.venue)} target="_blank" rel="noreferrer">{tx('screens.PrivateCoachSchedule.11')}</a><Attendance sessionId={s.id}/><CancelSession sessionId={s.id} onDone={()=>setSessions(old=>old.map(x=>x.id===s.id?{...x,status:'cancelled'}:x))}/></>}</article>)}
 <form onSubmit={e=>{e.preventDefault();void addSession();}} style={{display:'grid',gap:8}}>
 <label>{tx('screens.PrivateCoachSchedule.12')}{' '}<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label>{tx('screens.PrivateCoachSchedule.13')}{' '}<select value={group} onChange={e=>setGroup(e.target.value)}><option value="">{tx('screens.PrivateCoachSchedule.14')}</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
 <label>{tx('screens.PrivateCoachSchedule.15')}{' '}<input required type="datetime-local" value={start} onChange={e=>setStart(e.target.value)}/></label>
 <label>{tx('screens.PrivateCoachSchedule.16')}{' '}<input required type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label>{tx('screens.PrivateCoachSchedule.17')}{' '}<input required maxLength={250} value={venue} onChange={e=>setVenue(e.target.value)}/></label>
 <label>{tx('screens.PrivateCoachSchedule.18')}{' '}<input required type="number" min={1} max={200} value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label>
 <button disabled={!ready||busy}>{tx('screens.PrivateCoachSchedule.19')}</button></form>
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
   if(!active)return;if(p.error||m.error){setError(tx('screens.PrivateCoachSchedule.20'));return;}
   setPeople(p.data??[]);setMembers((m.data??[]).map(x=>x.player_id));
  });return()=>{active=false;};
 },[businessId,group.id]);
 async function add(){
  if(!supabase||!selected||busy)return;setBusy(true);
  try{const {error}=await supabase.from('coaching_group_members').insert({group_id:group.id,business_id:businessId,player_id:selected});if(error)throw error;setMembers(old=>[...old,selected]);setSelected('');}catch{setError(tx('screens.PrivateCoachSchedule.21'));}finally{setBusy(false);}
 }
 return <div><strong>{group.name}</strong><p>{people.filter(p=>members.includes(p.player_id)).map(p=>p.first_name+' '+p.last_name).join(', ')||tx('screens.PrivateCoachSchedule.22')}</p><select aria-label={tx('screens.PrivateCoachSchedule.23')} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{tx('screens.PrivateCoachSchedule.24')}</option>{people.filter(p=>!members.includes(p.player_id)).map(p=><option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}</select><button type="button" disabled={!selected||busy} onClick={()=>void add()}>{tx('screens.PrivateCoachSchedule.25')}</button>{error&&<p role="alert">{error}</p>}</div>;
}
type AttendanceRow={player_id:string;player_name:string;attendance:string};
function Attendance({sessionId}:{sessionId:string}){
 const [rows,setRows]=useState<AttendanceRow[]>([]);
 const [open,setOpen]=useState(false);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 async function load(){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {data,error}=await supabase.rpc('coaching_attendance',{p_session:sessionId});if(error)throw error;setRows(data??[]);setOpen(true);}catch{setError(tx('screens.PrivateCoachSchedule.26'));}finally{setBusy(false);}
 }
 async function mark(id:string,status:string){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {error}=await supabase.rpc('set_coaching_attendance',{p_session:sessionId,p_player:id,p_status:status});if(error)throw error;setRows(old=>old.map(r=>r.player_id===id?{...r,attendance:status}:r));}catch{setError(tx('screens.PrivateCoachSchedule.27'));}finally{setBusy(false);}
 }
 return <div><button type="button" disabled={busy} onClick={()=>void load()}>{tx('screens.PrivateCoachSchedule.28')}</button>{open&&(!rows.length?<p>{tx('screens.PrivateCoachSchedule.29')}</p>:rows.map(r=><label key={r.player_id} style={{display:'block'}}>{r.player_name}<select disabled={busy} value={r.attendance} onChange={e=>void mark(r.player_id,e.target.value)}><option value="pending">{tx('screens.PrivateCoachSchedule.30')}</option><option value="present">{tx('screens.PrivateCoachSchedule.31')}</option><option value="late">{tx('screens.PrivateCoachSchedule.32')}</option><option value="absent">{tx('screens.PrivateCoachSchedule.33')}</option></select></label>))}{error&&<p role="alert">{error}</p>}</div>;
}

/** Cancels a session for everyone booked (they get a notification). Two taps, no browser dialog. */
function CancelSession({sessionId,onDone}:{sessionId:string;onDone:()=>void}){
 const [open,setOpen]=useState(false);
 const [reason,setReason]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 async function cancel(){
  if(!supabase||busy)return;setBusy(true);setError('');
  try{const {error}=await supabase.rpc('cancel_coaching_session',{p_session:sessionId,p_reason:reason.trim()});if(error)throw error;onDone();}catch{setError(tx('screens.PrivateCoachSchedule.34'));}finally{setBusy(false);}
 }
 if(!open)return <button type="button" onClick={()=>setOpen(true)}>{tx('screens.PrivateCoachSchedule.35')}</button>;
 return <div><label>{tx('screens.PrivateCoachSchedule.36')}{' '}<input maxLength={120} value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>void cancel()}>{tx('screens.PrivateCoachSchedule.37')}</button><button type="button" disabled={busy} onClick={()=>setOpen(false)}>{tx('screens.PrivateCoachSchedule.38')}</button>{error&&<p role="alert">{error}</p>}</div>;
}
