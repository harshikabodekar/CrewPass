import {admin,admit,demo,insert,key,rows,update} from '../../lib/store'
import {issue,verify} from '../../lib/pass.mjs'
import {suggest} from '../../lib/ai'
import {randomUUID} from 'node:crypto'
import {hasEmailOtp} from '../../lib/auth.mjs'

const str=(s:unknown,n=120)=>typeof s==='string'?s.trim().slice(0,n):''
function check(ok:unknown,msg='Access denied'):asserts ok{if(!ok)throw Error(msg)}
const required=(s:unknown)=>{const v=str(s);check(v,'Complete all required fields');return v}
async function entrySummary(event:string){
 if(demo){const data=await rows('registrations',{event});return {registered:data.length,admitted:data.filter(r=>r.admitted_at).length}}
 const db=admin();const [all,checked]=await Promise.all([db.from('registrations').select('id',{head:true,count:'exact'}).eq('event',event),db.from('registrations').select('id',{head:true,count:'exact'}).eq('event',event).not('admitted_at','is',null)]);
 if(all.error||checked.error)throw Error('Could not load entry counts')
 return {registered:all.count??0,admitted:checked.count??0}
}
async function photo(path:string){
 if(demo)return path
 if(!path)return null
 return (await admin().storage.from('selfies').createSignedUrl(path,60)).data?.signedUrl
}
export async function POST(req:Request){
 try{
  check(req.headers.get('content-type')?.startsWith('application/json'))
  check(Number(req.headers.get('content-length'))<4100000,'File too large')
  const b=await req.json()
  const token=req.headers.get('authorization')?.slice(7)||''
  let user=token,email=''
  if(demo){
   check(['localhost','127.0.0.1'].includes(new URL(req.url).hostname)&&/^demo[0-7]$/.test(user))
   email=user+'@example.test'
  }else{
   const {data}=await admin().auth.getUser(token)
   check(data.user?.email_confirmed_at&&data.user.email,'Sign in again')
   user=data.user.id;email=data.user.email
   if(b.action==='register'){
    const {data:verified,error}=await admin().auth.getClaims(token)
    check(!error&&verified?.claims.sub===user&&hasEmailOtp(verified.claims.amr),'To register for a pass, sign out and log in using an email code.')
   }
  }
  const result=await run(b,user,email)
  return Response.json(result||{ok:true},{headers:{'Cache-Control':'no-store'}})
 }catch(e){return Response.json({error:e instanceof Error?e.message:'Try again'},{status:400})}
}
async function run(b:any,user:string,email:string){
 const {action,event}=b
 const me=(await rows('profiles',{id:user}))[0]
 const mine=await rows('memberships',{user})
 async function profile(crew:boolean){
  const full_name=required(b.name),phone=str(b.phone,18)
  check(full_name.split(/\s+/).length>=2,'Include your surname')
  if(crew)check(/^\+?\d{7,15}$/.test(phone),'Enter a valid phone number')
  const values={full_name,email,phone:phone||me?.phone||''}
  if(me)await update('profiles',{id:user},values)
  else await insert('profiles',[{id:user,...values}])
 }
 if(action==='profile'){
  const full_name=required(b.name),phone=str(b.phone,18)
  check(full_name.split(/\s+/).length>=2,'Include your surname')
  check(!phone||/^\+?\d{7,15}$/.test(phone),'Enter a valid phone number')
  const values={full_name,email,phone}
  if(me)await update('profiles',{id:user},values);else await insert('profiles',[{id:user,...values}])
  return {me:{id:user,...values}}
 }
 if(action==='create'){
  const methods:string[]=b.methods.filter((v:string)=>['college','organisation','any'].includes(v))
  const domains=str(b.domains,500).toLowerCase().split(/[, ]+/).filter(Boolean)
  check(methods.length&&(methods.includes('any')||domains.length),'Choose verification and enter allowed domains')
  check(/^\d{4}-\d\d-\d\d$/.test(b.date),'Check event date')
  await profile(true)
  const id=await insert('events',[{name:required(b.title),venue:required(b.venue),date:b.date,verification_methods:methods,allowed_email_domains:domains,teams:['Core']}])
  await insert('memberships',[{user,event:id,role:'organiser',designation:'Organiser',team:'Core',status:'approved'}])
  return {id}
 }
 if(action==='list'){
  const ids=[...new Set([...mine.map(m=>m.event),...(event?[required(event)]:[])])]
  return {events:(await Promise.all(ids.map(id=>rows('events',{id})))).flat(),me:{...me,email},memberships:mine.map(({event,role,status})=>({event,role,status}))}
 }
 const ev=(await rows('events',{id:required(event)}))[0]
 check(ev,'Unknown event link')
 const member=mine.find(m=>m.event===event)
 if(action==='join'){
  check(!member,'You already joined')
  await profile(true)
  return insert('memberships',[{user,event,role:'volunteer',status:'pending',designation:b.requestedRole==='lead'?'Requested role: Lead':b.requestedRole==='coordinator'?'Requested role: Coordinator':'Volunteer',team:'Core'}]).then(()=>({ok:true}))
 }
 const reg=async()=> (await rows('registrations',{event,user}))[0]
 if(action==='register'){
  check(!member||member.role==='attendee')
  check(!await reg(),'Already registered')
  check(ev.verification_methods.includes('any')||ev.allowed_email_domains.includes(email.split('@')[1].toLowerCase()),'Use an approved email domain')
  check(b.consent===true&&typeof b.image==='string'&&b.image.startsWith('data:image/jpeg;base64,/9j/')&&b.image.length<2000000,'Consent and a JPEG selfie are required')
  await profile(false)
  let path=b.image
  if(!demo){
   path=event+'/'+randomUUID()+'.jpg'
   const {error}=await admin().storage.from('selfies').upload(path,Buffer.from(b.image.split(',')[1],'base64'),{contentType:'image/jpeg'})
   check(!error,'Selfie upload failed')
  }
  try{
   if(!member)await insert('memberships',[{event,user,role:'attendee',status:'approved'}])
   await insert('registrations',[{event,user,method:ev.verification_methods.includes('any')?'any':ev.verification_methods[0],selfie_path:path,consent_at:new Date().toISOString()}])
  }catch(e){if(!demo)await admin().storage.from('selfies').remove([path]);throw e}
  return {ok:true}
 }
 const role=member?.status==='approved'?member.role:''
 const manager=['organiser','lead'].includes(role)
 const crew=['organiser','lead','coordinator','volunteer','gate'].includes(role)
 if(action==='state'&&!crew)return {member,registered:!!await reg(),user,schedule:role==='attendee'?await rows('schedule_items',{event}):[]}
 if(action==='schedule_save'){
  check(role==='organiser')
  const starts=new Date(b.starts_at),ends=new Date(b.ends_at)
  check(Number.isFinite(+starts)&&Number.isFinite(+ends)&&ends>starts,'End time must be after start time')
  const slot={title:required(b.title),team:required(b.team),venue:required(b.venue),starts_at:starts.toISOString(),ends_at:ends.toISOString()}
  if(b.id)await update('schedule_items',{event,id:required(b.id)},slot);else await insert('schedule_items',[{event,...slot}])
  return {ok:true}
 }
 if(action==='pass'){
  const r=await reg()
  check(role==='attendee'&&r?.selfie_path)
  return issue(event,r.id,key())
 }
 check(crew)
 if(action==='scan'||action==='override'){
  const override=action==='override'
  check(role===(override?'lead':'gate'))
  const note=override?required(b.reason):null
  const parsed=override?{id:required(b.id),error:''}:verify(str(b.token,1000),event,key())
  if(parsed.error){
   await insert('entry_logs',[{event,scanned_by:user,result:parsed.error,created_at:new Date().toISOString()}])
   return {result:parsed.error}
  }
  const result=await admit(event,parsed.id!,user,note)
  const r=(await rows('registrations',{event,id:parsed.id}))[0]
  if(!r)return {result}
  return {result,name:(await rows('profiles',{id:r.user}))[0].full_name,image:await photo(r.selfie_path)}
 }
 if(action==='lookup'){
  check(role==='lead')
  const query=required(b.query).toLowerCase()
  const guests=await rows('registrations',{event})
  return {guests:(await Promise.all(guests.map(async r=>({id:r.id,name:(await rows('profiles',{id:r.user}))[0].full_name})))).filter(x=>x.name.toLowerCase().includes(query)).slice(0,10)}
 }
 const members=(await rows('memberships',{event})).filter(m=>m.role!=='attendee'&&(m.status==='approved'||role==='organiser'&&m.status==='pending'))
 if(action==='approve'){
  check(role==='organiser'&&['lead','coordinator','volunteer','gate'].includes(b.role))
  await update('memberships',{event,id:required(b.id),status:'pending'},{role:b.role,team:required(b.team),designation:required(b.designation),status:'approved'})
  return
 }
 const approved=members.filter(m=>m.status==='approved')
 if(action==='assign'){
  check(manager&&(!b.leadOnly||role==='organiser')&&Array.isArray(b.tasks)&&b.tasks.length>0&&b.tasks.length<=40)
  const batch=b.tasks.map((t:any)=>{
   check(approved.some(m=>m.user===t.assignee&&(!b.leadOnly||m.role==='lead'))||(!b.leadOnly&&!t.assignee&&role==='organiser'&&b.plan),b.leadOnly?'Choose an approved lead':'Choose an approved owner')
   return {event,title:required(t.title),description:str(t.description,800),team:required(t.team),assignee:t.assignee||null,due_at:new Date(t.due_at).toISOString(),status:'assigned'}
  })
  await insert('tasks',batch)
  return
 }
 const tasks=await rows('tasks',{event})
 const task=tasks.find(t=>t.id===b.id)
 if(action==='status'){
  check(task&&(task.assignee===user||manager)&&['accepted','stuck','done'].includes(b.status))
  await update('tasks',{event,id:task.id},{status:b.status});return
 }
 if(action==='owner'){
  check(manager&&task&&approved.some(m=>m.user===b.assignee))
  await update('tasks',{event,id:task.id},{assignee:b.assignee,status:'assigned'});return
 }
 if(action==='message'){
  check(task&&str(b.body))
  await insert('messages',[{event,task:task.id,author:user,body:str(b.body,800),created_at:new Date().toISOString()}]);return
 }
 const directory:Record<string,any>[]=await Promise.all(members.map(async m=>{
  const p=(await rows('profiles',{id:m.user}))[0]
  return {...m,name:p.full_name,phone:p.phone}
 }))
 if(action==='state'){
  const entry=role==='organiser'?await entrySummary(event):undefined
  return {user,member,directory,tasks,messages:await rows('messages',{event}),entry,schedule:role==='organiser'?await rows('schedule_items',{event}):undefined}
 }
 check(action==='ask'||action==='plan'&&role==='organiser'||['voice','nudge'].includes(action)&&manager)
 return suggest(b,ev,tasks,directory.filter(m=>m.status==='approved').map(({user,name,team,designation})=>({user,name,team,designation}))).catch(err=>{
  if(demo&&!process.env.GEMINI_API_KEY)throw err
  throw Error('Could not generate a draft. Check the server settings or try again.')
 })
}

