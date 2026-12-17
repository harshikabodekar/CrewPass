import {createClient} from '@supabase/supabase-js'
import {seed} from './seed'
import {randomUUID,randomBytes} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
export const demo=process.env.NODE_ENV==='development'&&!process.env.NEXT_PUBLIC_SUPABASE_URL
const path='.local/demo.json'
export const admin=()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
type Row=Record<string,any>
function save(data:Row){
 mkdirSync('.local',{recursive:true})
 writeFileSync(path+'.tmp',JSON.stringify(data))
 renameSync(path+'.tmp',path)
}
function load():Row{
 if(!existsSync(path))save({...seed(),secret:randomBytes(32).toString('hex')})
 const data=JSON.parse(readFileSync(path,'utf8'));const fixture=seed();data.schedule_items??=fixture.schedule_items;const demoEvent=data.events.find((e:Row)=>e.id===fixture.events[0].id);if(demoEvent&&!demoEvent.start_time)demoEvent.start_time=fixture.events[0].start_time;data.expense_entries??=[];data.team_reviews??=[];data.coordinator_team_requests??=[];if(!data.profiles.some((p:Row)=>p.id==='demo7')){data.profiles.push(fixture.profiles[7]);data.memberships.push(fixture.memberships[7])}return data
}
export function key(){
 const secret=demo?load().secret:process.env.PASS_SECRET
 if(!secret||secret.length<32)throw Error('Configure PASS_SECRET')
 return secret
}
const matches=(r:Row,f:Row)=>Object.keys(f).every(k=>r[k]===f[k])
export async function rows(table:string,f:Row={}):Promise<Row[]>{
 if(demo)return load()[table].filter((r:Row)=>matches(r,f))
 const {data,error}=await admin().from(table).select('*').match(f)
 if(error)throw Error('Database read failed')
 return data
}
export async function insert(table:string,items:Row[]){
 const batch=items.map(r=>({id:randomUUID(),...r}))
 if(demo){
  const d=load()
  if(['memberships','registrations'].includes(table)&&batch.some(x=>d[table].some((y:Row)=>matches(y,{event:(x as Row).event,user:(x as Row).user}))))throw Error('Already registered')
  if(table==='coordinator_team_requests'&&batch.some(x=>d[table].some((r:Row)=>r.event===(x as Row).event&&r.user===(x as Row).user&&['pending','approved'].includes(r.status))))throw Error('Only one pending or approved second team is allowed.')
  d[table].push(...batch);save(d)
 }else if((await admin().from(table).insert(batch)).error)throw Error('Could not save '+table)
 return batch[0].id
}
export async function update(table:string,f:Row,change:Row){
 if(demo){
  const d=load(),r=d[table].find((v:Row)=>matches(v,f))
  if(!r)throw Error('Refresh and try again')
  Object.assign(r,change);save(d)
 }else if((await admin().from(table).update(change).match(f).select('id').single()).error)throw Error('Refresh and try again')
}
export async function admit(e:string,r:string,actor:string,note:string|null){
 if(!demo){
  const {data,error}=await admin().rpc('admit',{e,r,actor,note})
  if(error)throw Error('Gate unavailable')
  return data
 }
 // No await between read and write in the single-process local demo.
 const d=load(),reg=d.registrations.find((v:Row)=>v.event===e&&v.id===r)
 const result=!reg?'invalid':reg.admitted_at?'duplicate':note?'override':'admitted'
 if(reg&&!reg.admitted_at)reg.admitted_at=new Date().toISOString()
 d.entry_logs.push({event:e,registration:r,scanned_by:actor,result,reason:note,created_at:new Date().toISOString()})
 save(d);return result
}
