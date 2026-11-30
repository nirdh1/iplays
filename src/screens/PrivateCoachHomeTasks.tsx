import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
type Task={id:string;title:string;instructions:string;repetitions:string;due_date:string;coaching_home_completions:{task_id:string}[]|{task_id:string}|null};
export function PrivateCoachHomeTasks({playerId,businessId}:{playerId:string;businessId?:string}){
 const [tasks,setTasks]=useState<Task[]>([]),[title,setTitle]=useState(''),[instructions,setInstructions]=useState(''),[repetitions,setRepetitions]=useState(''),[date,setDate]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;if(!supabase)return;
 let q=supabase.from('coaching_home_tasks').select('id,title,instructions,repetitions,due_date,coaching_home_completions(task_id)').eq('player_id',playerId);
 if(businessId)q=q.eq('business_id',businessId);
 void q.order('due_date').then(({data,error})=>{if(!active)return;if(error)setError(error.message);else setTasks(data as Task[]);});
 return()=>{active=false;};},[playerId,businessId,revision]);
 async function save(){if(!supabase||!businessId||busy)return;setBusy(true);setError('');
 try{const {error}=await supabase.from('coaching_home_tasks').insert({player_id:playerId,business_id:businessId,title:title.trim(),instructions,repetitions,due_date:date});if(error)throw error;setTitle('');setInstructions('');setRepetitions('');setRevision(x=>x+1);}catch{setError('שמירת התרגיל נכשלה');}finally{setBusy(false);}}
 function done(t:Task){return Array.isArray(t.coaching_home_completions)?t.coaching_home_completions.length>0:!!t.coaching_home_completions;}
 async function toggle(t:Task){if(!supabase||busy)return;setBusy(true);setError('');try{const {error}=await(done(t)?supabase.from('coaching_home_completions').delete().eq('task_id',t.id):supabase.from('coaching_home_completions').insert({task_id:t.id}));if(error)throw error;setRevision(x=>x+1);}catch{setError('עדכון ביצוע נכשל');}finally{setBusy(false);}}
 return <section dir="rtl"><h3>תרגול אישי בבית</h3><p>בוצעו {tasks.filter(done).length} מתוך {tasks.length} תרגילים</p>
 {businessId&&<form onSubmit={e=>{e.preventDefault();void save();}} style={{display:'grid',gap:8}}><label>תרגיל <input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>הוראות <textarea maxLength={3000} value={instructions} onChange={e=>setInstructions(e.target.value)}/></label><label>חזרות / משך <input value={repetitions} onChange={e=>setRepetitions(e.target.value)}/></label><label>לביצוע עד <input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label><button disabled={busy}>הוספת תרגיל</button></form>}
 {error&&<p role="alert">{error}</p>}{tasks.map(t=><article key={t.id}><h4>{t.title}</h4><p>{t.instructions}</p><p>{t.repetitions} · {t.due_date}</p>{businessId?<span>{done(t)?'בוצע':'טרם בוצע'}</span>:<label><input type="checkbox" disabled={busy} checked={done(t)} onChange={()=>void toggle(t)}/> בוצע</label>}</article>)}</section>;
}
