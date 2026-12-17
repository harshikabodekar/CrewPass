import {admin,admit,demo,insert,key,rows,update} from '../../lib/store'
import {issueEventPass,verify} from '../../lib/pass.mjs'
import {suggest} from '../../lib/ai'
import {randomUUID} from 'node:crypto'
import {hasEmailOtp} from '../../lib/auth.mjs'
import {billingAction} from '../../lib/billing'
import {accountView,removeAvatar,saveAvatar} from '../../lib/profile-avatar'
import {makeProgress,teamList,sameTeam} from '../../lib/team-progress'

const str=(s:unknown,n=120)=>typeof s==='string'?s.trim().slice(0,n):''
function check(ok:unknown,msg='Access denied'):asserts ok{if(!ok)throw Error(msg)}
const eventTime=(v:unknown)=>{check(typeof v==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v),'Enter a valid event start time');return v}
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
  const chosen=b.avatar===undefined?undefined:b.avatar===''?null:await saveAvatar(user,b.avatar)
  const values={full_name,email,phone,...(chosen===undefined?{}:{avatar_path:chosen})}
  try{
   if(me)await update('profiles',{id:user},values);else await insert('profiles',[{id:user,...values}])
  }catch(e){if(chosen)await removeAvatar(chosen,user);throw e}
  if(chosen!==undefined&&me?.avatar_path&&me.avatar_path!==chosen)await removeAvatar(me.avatar_path,user)
  return {me:await accountView({id:user,...me,...values},email)}
 }
 if(action==='create'){
  const methods:string[]=b.methods.filter((v:string)=>['college','organisation','any'].includes(v))
  const domains=str(b.domains,500).toLowerCase().split(/[, ]+/).filter(Boolean)
  check(methods.length&&(methods.includes('any')||domains.length),'Choose verification and enter allowed domains')
  check(/^\d{4}-\d\d-\d\d$/.test(b.date),'Check event date')
  await profile(true)
  const id=await insert('events',[{name:required(b.title),venue:required(b.venue),date:b.date,...(b.startTime?{start_time:eventTime(b.startTime)}:{}),verification_methods:methods,allowed_email_domains:domains,teams:teamList(['Core',...str(b.teamNames,1800).split(',')]).slice(0,25)}])
  await insert('memberships',[{user,event:id,role:'organiser',designation:'Organiser',team:'Core',status:'approved'}])
  return {id}
 }
 if(action==='list'){
  const ids=[...new Set([...mine.map(m=>m.event),...(event?[required(event)]:[])])]
  return {events:(await Promise.all(ids.map(id=>rows('events',{id})))).flat(),me:await accountView(me,email),memberships:mine.map(({event,role,status})=>({event,role,status}))}
 }
 const ev=(await rows('events',{id:required(event)}))[0]
 check(ev,'Unknown event link')
 const teamChoices=teamList([...(ev.teams||[]),'Core'])
 const fromTeams=(candidate:unknown)=>{check(typeof candidate==='string','Choose a team');const found=teamChoices.find(t=>sameTeam(t,candidate));check(found,'Choose one of the event teams');return found}
 const member=mine.find(m=>m.event===event)
 if(action==='join'){
  check(!member,'You already joined')
  const requested=b.requestedRole==='lead'||b.requestedRole==='coordinator'?b.requestedRole:'volunteer'
  const team=fromTeams(b.team||(requested==='volunteer'?'Core':''))
  await profile(true)
  await insert('memberships',[{user,event,role:requested,status:'pending',designation:requested==='lead'?'Lead':requested==='coordinator'?'Coordinator':'Volunteer',team}])
  return {ok:true}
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
 if(['expense_list','expense_create','expense_photo'].includes(action))return billingAction(b,event,user,role)
 const extraTable='coordinator_team_requests'
 const approvedExtras=()=>rows(extraTable,{event,status:'approved'})
 if(action==='team_extra_state'){
  check(role==='organiser'||role==='coordinator')
  const requests=await rows(extraTable,role==='organiser'?{event}:{event,user})
  const visible=requests.sort((a,b)=>b.created_at.localeCompare(a.created_at))
  const found=await Promise.all(visible.map(async ({id,user:uid,team,reason,status})=>{
   if(role!=='organiser')return {id,team,reason,status}
   const [person,member]=await Promise.all([rows('profiles',{id:uid}),rows('memberships',{event,user:uid})])
   return {id,team,reason,status,name:person[0]?.full_name||'Coordinator',primary:member[0]?.team||''}
  }))
  return {primary:member?.team||'',teams:teamChoices.filter(t=>!sameTeam(t,member?.team)),requests:found}
 }
 if(action==='team_extra_request'){
  check(role==='coordinator')
  const team=fromTeams(b.team),reason=typeof b.reason==='string'?b.reason.trim():''
  check(!sameTeam(team,member?.team),'This is already your primary team.')
  check(reason.length&&reason.length<=400,'Explain why you need to join (up to 400 characters).')
  check(!(await rows(extraTable,{event,user})).some(r=>['pending','approved'].includes(r.status)),'Only one pending or approved second team is allowed.')
  await insert(extraTable,[{event,user,team,reason,status:'pending',created_at:new Date().toISOString()}])
  return {ok:true}
 }
 if(action==='team_extra_decide'){
  check(role==='organiser'&&['approved','rejected'].includes(b.decision))
  const id=required(b.id)
  const r=(await rows(extraTable,{event,id,status:'pending'}))[0]
  check(r,'This request is no longer pending.')
  if(b.decision==='approved'){
   const current=(await rows('memberships',{event,user:r.user,role:'coordinator',status:'approved'}))[0]
   check(current&&!sameTeam(current.team,r.team),'The requester must have an approved primary coordinator team.')
   fromTeams(r.team)
  }
  await update(extraTable,{event,id,status:'pending'},{status:b.decision,decided_by:user,decided_at:new Date().toISOString()})
  return {ok:true}
 }
 if(action==='event_time_save'){
  check(role==='organiser')
  await update('events',{id:event},{start_time:eventTime(b.startTime)});return {ok:true}
 }
 if(action==='team_add'){
  check(role==='organiser')
  const [team]=teamList([b.team])
  check(team,'Enter a team name up to 60 characters')
  check(teamChoices.length<25,'This event has reached its 25-team limit')
  check(!teamChoices.some(t=>sameTeam(t,team)),'That team already exists')
  await update('events',{id:event},{teams:[...teamChoices,team]});return {ok:true}
 }
 if(action==='team_review_add'){
  check(role==='organiser')
  const team=fromTeams(b.team),body=typeof b.body==='string'?b.body.trim():''
  check(body.length>0&&body.length<=800,'Write a comment of up to 800 characters')
  await insert('team_reviews',[{event,team,body,author:user,author_name:me?.full_name||'Organizer',created_at:new Date().toISOString()}])
  return {ok:true}
 }
 if(action==='team_progress'){
  check(['organiser','lead','coordinator','volunteer'].includes(role))
  const ownTeam=typeof member?.team==='string'?member.team:''
  const extras=await approvedExtras()
  const reviewTeams=[ownTeam,...extras.filter(x=>role==='coordinator'&&x.user===user).map(x=>x.team)]
  const reviews=(await rows('team_reviews',{event})).filter(r=>role==='organiser'||reviewTeams.some(t=>sameTeam(r.team,t))).sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(({id,team,body,author_name,created_at})=>({id,team,body,author_name,created_at}))
  const reportTeams=role==='organiser'?teamChoices:ownTeam?[ownTeam]:[]
  if(!['organiser','lead'].includes(role))return {reports:[],teams:reportTeams,reviews}
  const members=await rows('memberships',{event})
  const tasks=await rows('tasks',{event})
  const roster=members.filter(m=>m.role!=='attendee').map(m=>({user:m.user,role:m.role,team:m.team,status:m.status}))
  const delegated=extras.flatMap(x=>{const m=roster.find(m=>m.user===x.user&&m.role==='coordinator'&&m.status==='approved');return m&&!sameTeam(m.team,x.team)?[{...m,team:x.team}]:[]})
  const reports=makeProgress(teamChoices,[...roster,...delegated],tasks,role==='lead'?ownTeam:undefined)
  await Promise.all(reports.map(async r=>{r.coordinators=await Promise.all(r.coordinators.map(async c=>({...c,name:(await rows('profiles',{id:c.id}))[0]?.full_name||'Coordinator'})))}))
  return {reports,teams:reportTeams,reviews}
 }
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
  const pass=issueEventPass(event,r.id,key(),ev.date)
  const ticket={reference:r.id,name:me?.full_name||'Participant',registered_at:r.consent_at,event_name:ev.name,venue:ev.venue,event_date:ev.date,event_time:ev.start_time||null,admitted:Boolean(r.admitted_at),expired:Date.now()>=pass.expires}
  return {...(ticket.admitted||ticket.expired?{}:pass),ticket}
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
  await update('memberships',{event,id:required(b.id),status:'pending'},{role:b.role,team:fromTeams(b.team),designation:required(b.designation),status:'approved'})
  return
 }
 const approved=members.filter(m=>m.status==='approved')
 const extraOwners=role==='lead'?(await approvedExtras()).filter(x=>sameTeam(x.team,member?.team)).map(x=>x.user):[]
 const canAssignMember=(m:Record<string,any>)=>role==='organiser'||sameTeam(m.team,member?.team)||m.role==='coordinator'&&extraOwners.includes(m.user)
 if(action==='assign'){
  check(manager&&(!b.leadOnly||role==='organiser')&&Array.isArray(b.tasks)&&b.tasks.length>0&&b.tasks.length<=40)
  const batch=b.tasks.map((t:any)=>{
   if(role==='lead')check(sameTeam(t.team,member?.team)&&approved.some(m=>m.user===t.assignee&&canAssignMember(m)),'Leads can assign tasks only within their team')
   check(approved.some(m=>m.user===t.assignee&&(!b.leadOnly||m.role==='lead'))||(!b.leadOnly&&!t.assignee&&role==='organiser'&&b.plan),b.leadOnly?'Choose an approved lead':'Choose an approved owner')
   return {event,title:required(t.title),description:str(t.description,800),team:required(t.team),assignee:t.assignee||null,due_at:new Date(t.due_at).toISOString(),status:'assigned'}
  })
  await insert('tasks',batch)
  return
 }
 const tasks=await rows('tasks',{event})
 const task=tasks.find(t=>t.id===b.id)
 const mayManageTask=role==='organiser'||role==='lead'&&sameTeam(task?.team,member?.team)
 if(action==='status'){
  check(task&&(task.assignee===user||mayManageTask)&&['accepted','stuck','done'].includes(b.status))
  await update('tasks',{event,id:task.id},{status:b.status});return
 }
 if(action==='owner'){
  check(mayManageTask&&task&&approved.some(m=>m.user===b.assignee&&canAssignMember(m)))
  await update('tasks',{event,id:task.id},{assignee:b.assignee,status:'assigned'});return
 }
 if(action==='message'){
  check(task&&str(b.body))
  await insert('messages',[{event,task:task.id,author:user,body:str(b.body,800),created_at:new Date().toISOString()}]);return
 }
 const directory:Record<string,any>[]=await Promise.all(members.map(async m=>{
  const p=(await rows('profiles',{id:m.user}))[0]
  return {...m,name:p.full_name,phone:p.phone,assignable:canAssignMember(m)}
 }))
 if(action==='state'){
  const entry=role==='organiser'?await entrySummary(event):undefined
  return {user,member,directory,tasks,messages:await rows('messages',{event}),entry,schedule:role==='organiser'?await rows('schedule_items',{event}):undefined}
 }
 if(action==='nudge')check(mayManageTask)
 check(action==='ask'||action==='plan'&&role==='organiser'||['voice','nudge'].includes(action)&&manager)
 return suggest(b,ev,tasks,directory.filter(m=>m.status==='approved').map(({user,name,team,designation})=>({user,name,team,designation}))).catch(err=>{
  if(demo&&!process.env.GEMINI_API_KEY)throw err
  throw Error('Could not generate a draft. Check the server settings or try again.')
 })
}

