import {PrivateCoachHomeTasks} from './PrivateCoachHomeTasks';
import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';
import { textDir } from '../i18n/format';
const kinds={strength:tx('screens.PrivateCoachDevelopment.0'),improvement:tx('screens.PrivateCoachDevelopment.1'),goal:tx('screens.PrivateCoachDevelopment.2'),measurement:tx('screens.PrivateCoachDevelopment.3'),feedback:tx('screens.PrivateCoachDevelopment.4')};
type Kind=keyof typeof kinds;
type Entry={visibility?:string;id:string;kind:Kind;title:string;notes:string;measured_value:number|null;unit:string|null;recorded_at:string;player_id:string};
type Player={player_id:string;first_name:string;last_name:string;is_self?:boolean};
export function PrivateCoachDevelopment({businessId}:{businessId?:string}){
 const [players,setPlayers]=useState<Player[]>([]);
 const [player,setPlayer]=useState('');
 const [entries,setEntries]=useState<Entry[]>([]);
 const [kind,setKind]=useState<Kind>('goal');
 const [title,setTitle]=useState('');
 const [notes,setNotes]=useState('');
 const [value,setValue]=useState('');
 const [unit,setUnit]=useState('');
 const [visibility,setVisibility]=useState<'family'|'staff'>('family');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 useEffect(()=>{
  let active=true;if(!supabase)return;
  void (businessId?supabase.rpc('coaching_roster',{p_business:businessId}):supabase.rpc('my_children')).then(({data,error})=>{
   if(!active)return;if(error){setError(tx('screens.PrivateCoachDevelopment.5'));return;}
   setPlayers(data??[]);
  });return()=>{active=false;};
 },[businessId]);
 useEffect(()=>{
  let active=true;setEntries([]);setReady(false);if(!supabase||!player)return;
  let q=supabase.from('coaching_development').select('id,kind,title,notes,measured_value,unit,recorded_at,player_id,visibility').eq('player_id',player);
  if(businessId)q=q.eq('business_id',businessId);
  void q.order('recorded_at',{ascending:false}).then(({data,error})=>{
   if(!active)return;if(error){setError(tx('screens.PrivateCoachDevelopment.6'));return;}
   setEntries(data??[]);setReady(true);
  });return()=>{active=false;};
 },[businessId,player]);
 async function save(){
  if(!supabase||!businessId||!player||!ready||busy||!title.trim())return;
  if(kind==='measurement'&&(!value.trim()||!Number.isFinite(Number(value))||!unit.trim())){setError(tx('screens.PrivateCoachDevelopment.7'));return;}
  setBusy(true);setError('');
  try{
   const {data,error}=await supabase.from('coaching_development').insert({business_id:businessId,player_id:player,kind,title:title.trim(),notes,measured_value:kind==='measurement'?Number(value):null,unit:kind==='measurement'?unit.trim():null,visibility}).select('id,kind,title,notes,measured_value,unit,recorded_at,player_id,visibility').single();
   if(error)throw error;
   setEntries(old=>[data,...old]);setTitle('');setNotes('');setValue('');setUnit('');
  }catch{setError(tx('screens.PrivateCoachDevelopment.8'));}finally{setBusy(false);}
 }
 return <section dir={textDir()}><h2>{tx('screens.PrivateCoachDevelopment.9')}</h2>
 <label>{tx('screens.PrivateCoachDevelopment.10')}{' '}<select disabled={busy} value={player} onChange={e=>{setPlayer(e.target.value);setError('');}}><option value="">{tx('screens.PrivateCoachDevelopment.11')}</option>{players.map(p=><option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}</select></label>
 {businessId&&player&&<form style={{display:'grid',gap:8}} onSubmit={e=>{e.preventDefault();void save();}}>
 <label>{tx('screens.PrivateCoachDevelopment.12')}{' '}<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>{tx('screens.PrivateCoachDevelopment.13')}{' '}<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 {kind==='measurement'&&<><label>{tx('screens.PrivateCoachDevelopment.14')}{' '}<input type="number" step="any" required value={value} onChange={e=>setValue(e.target.value)}/></label><label>{tx('screens.PrivateCoachDevelopment.15')}{' '}<input required maxLength={40} value={unit} onChange={e=>setUnit(e.target.value)}/></label></>}
 <label>{tx('screens.PrivateCoachDevelopment.16')}{' '}<select value={visibility} onChange={e=>setVisibility(e.target.value as 'family'|'staff')}><option value="family">{tx('screens.PrivateCoachDevelopment.17')}</option><option value="staff">{tx('screens.PrivateCoachDevelopment.18')}</option></select></label>
 <label>{tx('screens.PrivateCoachDevelopment.19')}{' '}<textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label><button disabled={!ready||busy}>{tx('screens.PrivateCoachDevelopment.20')}</button></form>}
 {error&&<p role="alert">{error}</p>}
 {ready&&!entries.length&&<p>{tx('screens.PrivateCoachDevelopment.21')}</p>}
 {entries.map(e=><article key={e.id} style={{border:'1px solid currentColor',borderRadius:12,padding:12,marginBlock:8}}><small>{kinds[e.kind]} · {new Date(e.recorded_at).toLocaleDateString(intlLocale())}{e.visibility==='staff'?tx('screens.PrivateCoachDevelopment.22'):''}</small><h3>{e.title}</h3>{e.kind==='measurement'&&<strong>{e.measured_value} {e.unit}</strong>}<p>{e.notes}</p></article>)}
 {player&&<PrivateCoachHomeTasks key={player} playerId={player} businessId={businessId}/>}
 </section>;
}
