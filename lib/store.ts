import {createClient} from '@supabase/supabase-js'
import {seed} from './seed'
import {sameTeam,keyTeam} from './team-progress'
import {festivalDays,istDay,admissionDecision} from './admission-days.mjs'
import {randomUUID,randomBytes} from 'node:crypto'
import {AsyncLocalStorage} from 'node:async_hooks'
import {existsSync,readFileSync,writeFileSync,mkdirSync,renameSync,statSync} from 'node:fs'
import {demoStatePage,readStateCursor,statePageSize,writeStateCursor,type StateSection} from './state-pages'
export const demo=process.env.NODE_ENV==='development'&&!process.env.NEXT_PUBLIC_SUPABASE_URL
const path='.local/demo.json'
export const admin=()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
type Row=Record<string,any>
const requestStore=new AsyncLocalStorage<{snapshot?:Row}>()
export function withRequestStore<T>(fn:()=>T):T{return demo?requestStore.run({},fn):fn()}
type ReadCache={signature:string;data:Row}
let demoReadCache:ReadCache|undefined
function immutable<T>(value:T):T{
 if(value&&typeof value==='object'){
  for(const child of Object.values(value))immutable(child)
  Object.freeze(value)
 }
 return value
}
function fileSignature():string|undefined{
 try{
  const stat=statSync(path,{bigint:true})
  return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')
 }catch{return undefined}
}
function readDemo(){
 const before=fileSignature()
 if(before&&demoReadCache?.signature===before)return demoReadCache.data
 const data=immutable(load())
 const after=fileSignature()
 // Never publish a snapshot whose file may have been replaced during its read.
 demoReadCache=before&&before===after?{signature:before,data}:undefined
 return data
}
function snapshot(){const ctx=requestStore.getStore();if(!ctx)return readDemo();return ctx.snapshot??=readDemo()}
function save(data:Row){
 mkdirSync('.local',{recursive:true})
 writeFileSync(path+'.tmp',JSON.stringify(data))
 renameSync(path+'.tmp',path)
 demoReadCache=undefined
 const ctx=requestStore.getStore();if(ctx)ctx.snapshot=immutable(data)
}
function load():Row{
 if(!existsSync(path))save({...seed(),secret:randomBytes(32).toString('hex')})
 const data=JSON.parse(readFileSync(path,'utf8'));const fixture=seed();data.schedule_items??=fixture.schedule_items;const demoEvent=data.events.find((e:Row)=>e.id===fixture.events[0].id);if(demoEvent&&!demoEvent.start_time)demoEvent.start_time=fixture.events[0].start_time;data.expense_entries??=[];data.team_reviews??=[];data.coordinator_team_requests??=[];if(!data.profiles.some((p:Row)=>p.id==='demo7')){data.profiles.push(fixture.profiles[7]);data.memberships.push(fixture.memberships[7])}data.registration_admissions??=[];data.gate_attempts??=[];data.guest_invites??=[];data.event_announcements??=[];data.workshop_bookings??=[];for(const m of data.memberships){if(m.role==='volunteer'){m.role='coordinator';if(m.designation==='Volunteer')m.designation='Coordinator'}}return data
}
export function key(){
 const secret=demo?snapshot().secret:process.env.PASS_SECRET
 if(!secret||secret.length<32)throw Error('Configure PASS_SECRET')
 return secret
}
const matches=(r:Row,f:Row)=>Object.keys(f).every(k=>r[k]===f[k])
export async function rows(table:string,f:Row={}):Promise<Row[]>{
 if(demo)return structuredClone(snapshot()[table].filter((r:Row)=>matches(r,f)))
 const {data,error}=await admin().from(table).select('*').match(f)
 if(error)throw Error('Database read failed')
 return data
}

export {InvalidStateCursor} from './state-pages'
/** The event must already be authorized by the caller. Returns at most 100 UI rows. */
function demoCrewScope(event:string,user:string){
 const d=snapshot(),actor=d.memberships.find((m:Row)=>m.event===event&&m.user===user&&m.status==='approved'&&['organiser','lead','coordinator','volunteer','gate'].includes(m.role))
 const teamsFor=(m:Row)=>[m.team,...(['coordinator','volunteer'].includes(m.role)?d.coordinator_team_requests.filter((r:Row)=>r.event===event&&r.user===m.user&&r.status==='approved').map((r:Row)=>r.team):[])].filter(Boolean)
 const actorTeams=actor?teamsFor(actor):[]
 const task=(t:Row)=>!!actor&&t.event===event&&(actor.role==='organiser'||t.assignee===user||actorTeams.some(a=>sameTeam(a,t.team)))
 const member=(m:Row)=>!!actor&&m.event===event&&m.role!=='attendee'&&(actor.role==='organiser'?['approved','pending'].includes(m.status):m.status==='approved'&&(m.user===user||teamsFor(m).some(t=>actorTeams.some(a=>sameTeam(a,t)))))
 return {task,member}
}
export async function canReadCrewTask(event:string,user:string,task:Row){
 if(demo)return demoCrewScope(event,user).task(task)
 const {data,error}=await admin().rpc('crew_task_visible',{p_event:event,p_actor:user,p_team:task.team??null,p_assignee:task.assignee??null})
 if(error)throw Error('Could not check task scope')
 return data===true
}
export async function scopedCrewMemberships(event:string,user:string):Promise<Row[]>{
 if(demo)return structuredClone(snapshot().memberships.filter(demoCrewScope(event,user).member))
 const out:Row[]=[]
 for(let offset=0;;offset+=250){
  const {data,error}=await admin().rpc('scoped_crew_memberships',{p_event:event,p_actor:user}).range(offset,offset+249)
  if(error||!Array.isArray(data))throw Error('Could not load team directory')
  out.push(...data);if(data.length<250)return out
 }
}
export async function crewEventSummary(event:string,user:string){
 if(demo){
  const counts=new Map<string,{team:string,total:number,done:number,stuck:number}>(),scope=demoCrewScope(event,user)
  let visible=0
  for(const t of snapshot().tasks){if(t.event!==event)continue;if(scope.task(t))visible++;const k=keyTeam(t.team);if(!k)continue;const x=counts.get(k)||{team:t.team,total:0,done:0,stuck:0};x.total++;if(t.status==='done')x.done++;if(t.status==='stuck')x.stuck++;counts.set(k,x)}
  return {teams:[...counts.values()].sort((a,b)=>a.team.localeCompare(b.team)),visible}
 }
 const {data,error}=await admin().rpc('crew_event_summary',{p_event:event,p_actor:user})
 if(error||!data||!Array.isArray(data.teams)||!Number.isSafeInteger(data.visible))throw Error('Could not load event progress')
 return data
}
export async function stateRowsPage(section:StateSection,event:string,cursor?:string,actor?:string):Promise<{items:Row[];next:string|null}>{
 const after=readStateCursor(section,event,cursor,demo)
 let page:Row[]
 if(demo){
  let source=snapshot()[section]
  if(actor){const scope=demoCrewScope(event,actor);if(section==='tasks')source=source.filter(scope.task);else{const allowed=new Set(snapshot().tasks.filter(scope.task).map((t:Row)=>t.id));source=source.filter((m:Row)=>allowed.has(m.task))}}
  page=demoStatePage(section,source,event,after)
 }else{
  const db=admin(),args={p_event:event,...(actor?{p_actor:actor}:{})}
  const {data,error}=section==='tasks'
   ?await db.rpc(actor?'scoped_state_tasks_page':'state_tasks_page',{...args,p_after:after?.id??null})
   :await db.rpc(actor?'scoped_state_messages_page':'state_messages_page',{...args,p_before_created:after?.at??null,p_before_id:after?.id??null})
  if(error||!Array.isArray(data))throw Error('Database read failed')
  page=data
 }
 const items=page.slice(0,statePageSize),last=items.at(-1)
 return {items,next:page.length>statePageSize&&last?writeStateCursor(section,event,last.id,last.created_at):null}
}
export async function stateTaskCounts(event:string,user:string):Promise<{total:number;done:number;mine:number}>{
 if(demo){
  const counts={total:0,done:0,mine:0}
  for(const t of snapshot().tasks){
   if(t.event!==event)continue
   counts.total++
   if(t.status==='done')counts.done++
   if(t.assignee===user)counts.mine++
  }
  return counts
 }
 const {data,error}=await admin().rpc('state_task_counts',{p_event:event,p_actor:user})
 if(error||!data||![data.total,data.done,data.mine].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Database read failed')
 return {total:data.total,done:data.done,mine:data.mine}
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

type GateResult={result:string;registration:string|null}
type GateAttemptInput={
 event:string;actor:string;attemptId:string;fingerprint:string
 registration?:string|null;invalidResult?:string|null;note:string|null;multiDay:boolean
}
type TaskCommentInput={event:string;task:string;author:string;body:string;requestId:string}
export class RetryConflict extends Error{
 constructor(){
  super('This retry ID was already used for a different request. Start a new action.')
  this.name='RetryConflict'
 }
}
const invalidScanResults=new Set(['invalid','expired','wrong event'])
const admissionResults=new Set(['admitted','override','duplicate','invalid','expired','wrong event','not today'])
function authorizeDemoGate(state:Row,event:string,actor:string,note:string|null){
 const membership=state.memberships.find((m:Row)=>m.event===event&&m.user===actor)
 if(membership?.status!=='approved'||(note===null?membership.role!=='gate':membership.role!=='lead'||!note.trim()))throw Error('Access denied')
}
// Pure in-memory application of the existing local admission rules. Callers save once.
function applyDemoGate(state:Row,e:string,r:string,actor:string,note:string|null,multiDay:boolean):GateResult{
 const registration=state.registrations.find((v:Row)=>v.event===e&&v.id===r)
 const now=new Date().toISOString()
 let result:string
 if(multiDay){
  const event=state.events.find((v:Row)=>v.id===e)
  const days=festivalDays(event?.date,event?.experience?.endDate)
  if(!days.length)throw Error('Multi-day admission unavailable')
  const today=istDay()
  const repeat=state.registration_admissions.some((a:Row)=>a.registration===r&&a.admission_day===today)
  result=registration?admissionDecision(days,registration.admission_days,today,repeat,note):'invalid'
  if(registration&&(result==='admitted'||result==='override')){
   state.registration_admissions.push({id:randomUUID(),event:e,registration:r,admission_day:today,admitted_at:now})
   registration.admitted_at??=now
  }
 }else{
  const event=state.events.find((v:Row)=>v.id===e)
  if(!event?.date)throw Error('Single-day admission unavailable')
  result=registration?admissionDecision([event.date],null,istDay(),Boolean(registration.admitted_at),note):'invalid'
  if(registration&&(result==='admitted'||result==='override'))registration.admitted_at=now
 }
 const registrationId=registration?r:null
 state.entry_logs.push({event:e,registration:registrationId,scanned_by:actor,result,reason:note,created_at:now})
 return {result,registration:registrationId}
}
export async function admit(e:string,r:string,actor:string,note:string|null){
 if(!demo){
  const {data,error}=await admin().rpc('admit',{e,r,actor,note})
  if(error)throw Error('Gate unavailable')
  return data
 }
 const state=load()
 authorizeDemoGate(state,e,actor,note)
 const {result}=applyDemoGate(state,e,r,actor,note,false)
 save(state);return result
}
export async function admitEventDay(e:string,r:string,actor:string,note:string|null){
 if(!demo){
  const {data,error}=await admin().rpc('admit_event_day',{e,r,actor,note})
  if(error)throw Error('Gate unavailable')
  return data
 }
 const state=load()
 authorizeDemoGate(state,e,actor,note)
 const {result}=applyDemoGate(state,e,r,actor,note,true)
 save(state);return result
}
/** Record the receipt and admission/audit log in one transaction. Never pass a QR token. */
export async function gateAttempt({event,actor,attemptId,fingerprint,registration,invalidResult,note,multiDay}:GateAttemptInput):Promise<GateResult>{
 if(!demo){
  const {data,error}=await admin().rpc('record_gate_attempt',{
   p_event:event,p_actor:actor,p_attempt_id:attemptId,p_fingerprint:fingerprint,
   p_registration:registration??null,p_invalid_result:invalidResult??null,p_note:note,p_multi_day:multiDay
  })
  if(error)throw Error('Gate unavailable. Retry the same attempt.')
  if(data?.status==='conflict')throw new RetryConflict()
  if(data?.status!=='ok'||!admissionResults.has(data.result)||(data.registration!==null&&typeof data.registration!=='string'))throw Error('Gate unavailable. Retry the same attempt.')
  return {result:data.result,registration:data.registration}
 }
 // No await: one read, synchronous mutation, atomic rename in the demo process.
 const state=load()
 authorizeDemoGate(state,event,actor,note)
 const prior=state.gate_attempts.find((attempt:Row)=>matches(attempt,{event,actor,attempt_id:attemptId}))
 if(prior){
  if(prior.fingerprint!==fingerprint)throw new RetryConflict()
  return {result:prior.result,registration:prior.registration}
 }
 let outcome:GateResult
 if(registration&&!invalidResult){
  outcome=applyDemoGate(state,event,registration,actor,note,multiDay)
 }else if(!registration&&note===null&&invalidResult&&invalidScanResults.has(invalidResult)){
  outcome={result:invalidResult,registration:null}
  state.entry_logs.push({event,registration:null,scanned_by:actor,result:invalidResult,reason:null,created_at:new Date().toISOString()})
 }else throw Error('Invalid gate attempt')
 state.gate_attempts.push({event,actor,attempt_id:attemptId,fingerprint,...outcome,created_at:new Date().toISOString()})
 save(state)
 return outcome
}
export async function saveTaskComment({event,task,author,body,requestId}:TaskCommentInput):Promise<{id:string}>{
 if(!demo){
  const {data,error}=await admin().rpc('save_task_comment_retryable',{
   p_event:event,p_task:task,p_author:author,p_body:body,p_request_id:requestId
  })
  if(error)throw Error('Comment could not be saved. Retry the same comment.')
  if(data?.status==='conflict')throw new RetryConflict()
  if(data?.status!=='ok'||typeof data.id!=='string')throw Error('Comment could not be saved. Retry the same comment.')
  return {id:data.id}
 }
 const state=load()
 const membership=state.memberships.find((m:Row)=>m.event===event&&m.user===author)
 if(membership?.status!=='approved'||!['organiser','lead','coordinator','gate'].includes(membership.role)||
  !state.tasks.some((t:Row)=>t.event===event&&t.id===task))throw Error('Access denied')
 const prior=state.messages.find((m:Row)=>matches(m,{event,author,request_id:requestId}))
 if(prior){
  if(prior.task!==task||prior.body!==body)throw new RetryConflict()
  return {id:prior.id}
 }
 if(!body.trim()||body.length>800)throw Error('Enter a valid comment')
 const id=randomUUID()
 state.messages.push({id,event,task,author,body,request_id:requestId,created_at:new Date().toISOString()})
 save(state)
 return {id}
}

export function createDemoEvent(actor:string,requestId:string,fingerprint:string,profile:Row,event:Row):string{
 const d=load()
 d.event_creation_attempts??=[]
 const previous=d.event_creation_attempts.find((r:Row)=>r.actor===actor&&r.request_id===requestId)
 if(previous){if(previous.fingerprint!==fingerprint)throw new RetryConflict();return previous.event}
 const existing=d.profiles.find((r:Row)=>r.id===actor)
 if(existing)Object.assign(existing,profile)
 else d.profiles.push({id:actor,...profile})
 const id=randomUUID()
 d.events.push({...event,id,owner_id:actor})
 d.memberships.push({id:randomUUID(),event:id,user:actor,role:'organiser',designation:'Organiser',team:'Core',status:'approved'})
 d.event_creation_attempts.push({actor,request_id:requestId,fingerprint,event:id})
 save(d)
 return id
}
export function registerDemoAttendee(event:string,user:string,registration:Row){
 const d=load()
 if(d.registrations.some((r:Row)=>r.event===event&&r.user===user))throw Error('Already registered')
 const member=d.memberships.find((m:Row)=>m.event===event&&m.user===user)
 if(member&&(member.role!=='attendee'||member.status!=='approved'))throw Error('Registration cannot change roles.')
 if(!member)d.memberships.push({id:randomUUID(),event,user,role:'attendee',status:'approved'})
 d.registrations.push({id:randomUUID(),event,user,...registration})
 save(d)
}
export function redeemDemoGuestInvite(event:string,user:string,hash:string,registration:Row){
 const d=load()
 const invite=d.guest_invites.find((r:Row)=>r.event===event&&r.token_hash===hash)
 if(!invite||invite.revoked_at||!(Date.parse(invite.expires_at)>Date.now())||invite.uses>=invite.max_uses)throw Error('This guest invite is unavailable.')
 if(d.registrations.some((r:Row)=>r.event===event&&r.user===user))throw Error('Already registered')
 const member=d.memberships.find((m:Row)=>m.event===event&&m.user===user)
 if(member&&(member.role!=='attendee'||member.status!=='approved'))throw Error('Guest invite cannot change roles.')
 if(!member)d.memberships.push({id:randomUUID(),event,user,role:'attendee',status:'approved'})
 d.registrations.push({id:randomUUID(),event,user,...registration,guest_invite:invite.id})
 invite.uses++
 save(d)
}
export async function cloneEventTemplate(event:string,user:string,title:string,date:string):Promise<string>{
 const {draftClonedEvent,parseCloneDay}=await import('./event-clone.mjs')
 parseCloneDay(date)
 if(!demo){
  const {data,error}=await admin().rpc('clone_event_template',{source_event:event,actor:user,new_name:title,new_day:date})
  if(error||typeof data!=='string')throw Error('Could not clone the event template. Check the name and date and try again.')
  return data
 }
 const state=load()
 const draft=draftClonedEvent(state,{eventId:event,actor:user,title,date},randomUUID)
 state.events.push(draft.event)
 state.memberships.push(draft.membership)
 state.schedule_items.push(...draft.slots)
 save(state)
 return draft.event.id
}
export function writeDemoWorkshop(event:string,id:string,actor:string,op:string,capacity:number|null){
 const d=load(),role=d.memberships.find((m:Row)=>m.event===event&&m.user===actor&&m.status==='approved')?.role
 const slot=d.schedule_items.find((s:Row)=>s.id===id&&s.event===event)
 if(!slot)throw Error('Unknown workshop.')
 const bookings=d.workshop_bookings.filter((b:Row)=>b.slot===id)
 const confirmed=()=>bookings.filter((b:Row)=>b.status==='confirmed').length
 const promote=()=>{for(const b of bookings.filter((r:Row)=>r.status==='waitlist').sort((a:Row,b:Row)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.id).localeCompare(String(b.id)))){if(confirmed()>=slot.capacity)break;b.status='confirmed'}}
 if(op==='capacity'){
  if(role!=='organiser'||capacity===null||capacity<confirmed())throw Error('Capacity cannot be below the confirmed booking count.')
  slot.capacity=capacity;promote();save(d);return 'saved'
 }
 if(role!=='attendee'||!slot.capacity||Date.parse(slot.starts_at)<=Date.now()||!d.registrations.some((r:Row)=>r.event===event&&r.user===actor))throw Error('Booking not available.')
 const existing=bookings.find((b:Row)=>b.user===actor)
 if(op==='book'){
  if(existing)return existing.status
  const status=confirmed()<slot.capacity?'confirmed':'waitlist'
  d.workshop_bookings.push({id:randomUUID(),event,slot:id,user:actor,status,created_at:new Date().toISOString()});save(d);return status
 }
 if(op==='cancel'){
  if(existing){d.workshop_bookings=d.workshop_bookings.filter((b:Row)=>b.id!==existing.id);if(existing.status==='confirmed'){existing.status='cancelled';promote()}save(d)}
  return 'cancelled'
 }
 throw Error('Invalid booking action.')
}

export async function crewMemberships(event:string,withPending=false):Promise<Row[]>{
 const statuses=withPending?['approved','pending']:['approved']
 if(demo)return structuredClone(snapshot().memberships.filter((m:Row)=>m.event===event&&m.role!=='attendee'&&statuses.includes(m.status)))
 const db=admin(),out:Row[]=[]
 for(let offset=0;;offset+=250){
  const {data,error}=await db.from('memberships').select('*').eq('event',event).neq('role','attendee').in('status',statuses).order('id').range(offset,offset+249)
  if(error)throw Error('Could not load the crew directory.')
  out.push(...data);if(data.length<250)return out
 }
}
export async function crewProfiles(ids:string[]):Promise<Map<string,Row>>{
 const all=[...new Set(ids)]
 if(demo){const keep=new Set(all);return new Map(snapshot().profiles.filter((p:Row)=>keep.has(p.id)).map((p:Row)=>[p.id,structuredClone(p)]))}
 const db=admin(),out=new Map<string,Row>()
 for(let index=0;index<all.length;index+=100){
  const {data,error}=await db.from('profiles').select('id,full_name,phone').in('id',all.slice(index,index+100))
  if(error)throw Error('Could not load crew profiles.')
  for(const p of data)out.set(p.id,p)
 }
 return out
}
