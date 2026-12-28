import {admin,gateAttempt,saveTaskComment,RetryConflict,cloneEventTemplate,crewMemberships,scopedCrewMemberships,crewEventSummary,canReadCrewTask,crewProfiles,demo,insert,key,rows,stateRowsPage,stateTaskCounts,InvalidStateCursor,update,withRequestStore} from '../../lib/store'
import {issueEventPass,verify} from '../../lib/pass.mjs'
import {issueCrewInvite,verifyCrewInvite} from '../../lib/crew-invite.mjs'
import {suggest} from '../../lib/ai'
import {themeDraft} from '../../lib/theme-draft'
import {ApiRateError,reserveApiRate,isJourneyAction,journeyContext} from '../../lib/api-rate-limit.mjs'
import {AiError,liveAiEnabled,type AiUsage} from '../../lib/ai-provider'
import {withAiGuard} from '../../lib/ai-guard'
import {requestTrace,REQUEST_ID_HEADER} from '../../lib/request-observability.mjs'
import {boundedJson,isAiAction,normalizeAiInput,RequestInputError} from '../../lib/ai-request.mjs'
import {normalizeEventPhone} from '../../lib/event-phone.mjs'
import {validateSelfie} from '../../lib/selfie.mjs'
import {canonicalRole,NewEventInputError,parseNewEvent,parseExperience,registrationBlock} from '../../lib/event-experience.mjs'
import {lookupAttendees} from '../../lib/gate'
import {accessBlock,modeForEvent,parseRegistrationAccess,participantIdentityBlock} from '../../lib/registration-access.mjs'
import {myWorkshops,workshopChange} from '../../lib/workshop'
import {teamHelp} from '../../lib/team-help'
import {nudgePhonePush,phonePushAction} from '../../lib/phone-push-service'
import {organizerInviteAction} from '../../lib/organizer-invites'
import {guestInviteAction,redeemGuestInvite} from '../../lib/guest-invites'
import {guestTokenHash} from '../../lib/guest-invite-policy.mjs'
import {festivalDays,selectedAdmissionDays,istDay} from '../../lib/admission-days.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {hasEmailOtp} from '../../lib/auth.mjs'
import {verifyAccount} from '../../lib/server-auth'
import {billingAction} from '../../lib/billing'
import {reportTeamTotals} from '../../lib/event-report-totals'
import {registerAttendee} from '../../lib/register-attendee'
import {createOwnedEvent} from '../../lib/create-event'
import {accountView,removeAvatar,saveAvatar} from '../../lib/profile-avatar'
import {teamList,sameTeam} from '../../lib/team-progress'
import {teamProgressReports} from '../../lib/team-progress-totals'
import {teamReviewPage} from '../../lib/team-review-page'

const logAiUsage=(action:string)=>(usage:AiUsage)=>console.info(JSON.stringify({event:'crewpass_ai_usage',action,...usage}))
// Keep scoped database lookup plus provider time below the duplicate reservation window.
async function aiContext<T>(work:()=>Promise<T>):Promise<T>{
 let timer:ReturnType<typeof setTimeout>|undefined
 const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new AiError(503,'ai_context_unavailable','Event details are taking too long to load. Try again.')),4000)})
 try{return await Promise.race([work(),timeout])}finally{if(timer!==undefined)clearTimeout(timer)}
}
function operationId(value:unknown){
 if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))
  throw new RequestInputError(400,'invalid_request_id','Start this action again to get a valid request ID.')
 return value.toLowerCase()
}
function operationText(value:unknown,max:number,problem:string){
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw new RequestInputError(400,'invalid_operation_input',problem)
 return value.trim()
}
const str=(s:unknown,n=120)=>typeof s==='string'?s.trim().slice(0,n):''
const knownUserErrors=new Set(["Enter a valid event date.","Choose an end date within 14 event days.","Choose an eligible event day.","Choose a valid start date.","Only the event organizer can clone this template.","Enter a new event name up to 120 characters.","The source has an invalid event date range.","Use a PNG, JPEG or WebP logo under 100 KB.","Choose a valid image file.","Choose a pricing model.","Choose a payment gateway.","Enter an INR amount from ₹1 to ₹50,000.","Enter up to 15 student-only email domains, not a domain shared with staff.","Last event day must be within 14 days of the start.","Enter at least two characters of a name or six characters of a pass reference.","This guest invite is unavailable.","Enter an invite label of 1 to 80 characters.","Choose an expiry between 1 and 336 hours.","Choose a usage limit between 1 and 500.","Choose who can register.","Enter 1 to 20 allowed email domains, without @ or wildcards.","Enter a valid amount in INR, with up to two decimal places.","Amount must be greater than zero.","Enter a title (up to 120 characters).","Enter a store name (up to 120 characters).","Enter a team tag (up to 120 characters).","Choose a supported photo no larger than 850 KB after resizing.","Choose a valid receipt or payment image.","Could not read that image. Try another photo.","Access denied","Invalid attachment type","Invalid expense ID","Attachment not found","Choose how to add this expense.","Attach a bill photo, or use Manual entry.","This photo is too large. Try a smaller image.","This invite does not change the role you already have.","Only the organizer can manage guest invites.","Revoke an invite before making another.","Choose an invite to revoke.","Could not use this guest invite. It may be expired, full or revoked, or you may already be registered.","Choose a valid profile photo.","Could not read the photo. Try a JPG or PNG.","Profile photo is too large.","Already registered","Only one pending or approved second team is allowed.","Refresh and try again","Guest invite cannot change roles.","Could not clone the event template. Check the name and date and try again.","Unknown workshop.","Capacity cannot be below the confirmed booking count.","Booking not available.","Invalid booking action.","Choose a valid workshop.","Enter a capacity of 1 to 7,000.","Could not update this workshop. Check its capacity, timing and your event access."])
function check(ok:unknown,msg='Access denied'):asserts ok{if(!ok)throw new RequestInputError(400,'request_rejected',msg)}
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
 const trace=requestTrace()
 let aiAction='',retryOperation=false,action:string|undefined
 const reply=(body:unknown,status=200,code?:string,headers:Record<string,string>={})=>{
  trace.finish({status,action,code})
  return Response.json(body,{status,headers:{...headers,'Cache-Control':'no-store',[REQUEST_ID_HEADER]:trace.id}})
 }
 try{
  let b=await boundedJson(req)
  action=typeof b.action==='string'?b.action:undefined
  aiAction=isAiAction(b.action)?b.action:''
  retryOperation=['scan','override','message'].includes(b.action)
  const header=req.headers.get('authorization')||''
  const token=/^Bearer +(.+)$/i.exec(header)?.[1]||''
  let user=token,email='',emailCode=false
  if(demo){
   const ok=['localhost','127.0.0.1'].includes(new URL(req.url).hostname)&&/^demo[0-7]$/.test(user)
   if(!ok)throw new RequestInputError(401,'auth_required','Sign in again.')
   email=user+'@example.test';emailCode=true
  }else{
   if(!token&&(aiAction||retryOperation))throw new RequestInputError(401,'auth_required','Sign in again.')
   if(!token)throw new RequestInputError(401,'auth_required','Sign in again.')
   // Verify both the account and OTP claims, in parallel for registration only.
   const verifier=admin()
   const [identity,claims]=await Promise.all([verifier.auth.getUser(token),['register','state'].includes(b.action)?verifier.auth.getClaims(token):Promise.resolve(undefined)])
   const {data,error:authError}=identity
   const account=verifyAccount(data.user,authError)
   user=account.user;email=account.email
   if(claims){
    const {data:verified,error}=claims
    emailCode=!error&&verified?.claims.sub===user&&hasEmailOtp(verified.claims.amr)
   }
  }
  if(aiAction){
   if(!demo&&!liveAiEnabled(aiAction))throw new AiError(503,'ai_disabled','Live AI is turned off. You can still use CrewPass without it.')
   const input=normalizeAiInput(b)
   const event=b.event===undefined||b.event===null||b.event===''?undefined:b.event
   if(event===undefined?aiAction!=='theme_draft':typeof event!=='string'||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(event)))
    throw new AiError(400,'invalid_ai_event','Choose a valid event first.')
   b={action:aiAction,event,...input}
  }
  let context: {profiles:Record<string,any>[];memberships:Record<string,any>[];events:Record<string,any>[];registrations:Record<string,any>[]}|undefined
  if(!demo&&!aiAction){
   if(isJourneyAction(action)){
    if(typeof b.event!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.event))throw new RequestInputError(400,'request_rejected','Choose a valid event first.')
    context=journeyContext(await reserveApiRate(()=>admin().rpc('reserve_crew_journey_request',{p_actor:user,p_event:b.event,p_action:action}).abortSignal(AbortSignal.timeout(1800)),user,action))
   }else await reserveApiRate((args:{p_actor:string;p_category:string})=>admin().rpc('reserve_crew_api_request',args).abortSignal(AbortSignal.timeout(1800)),user,action,b.mode)
  }
  const result=await withRequestStore(()=>run(b,user,email,context,emailCode))
  return reply(result||{ok:true})
 }catch(e){
  if(e instanceof AiError||e instanceof RequestInputError||e instanceof ApiRateError){
   const extra:Record<string,string>={}
   if((e instanceof AiError||e instanceof ApiRateError)&&e.retryAfterSeconds)extra['Retry-After']=String(e.retryAfterSeconds)
   return reply({error:e.message,code:e.code},e.status,e.code,extra)
  }
  if(e instanceof NewEventInputError)return reply({error:e.message,code:'event_input_required'},400,'event_input_required')
  if(e instanceof InvalidStateCursor)
   return reply({error:'That page is out of date. Refresh the event and try again.',code:'invalid_state_cursor'},400,'invalid_state_cursor')
  if(aiAction)return reply({error:'AI is temporarily unavailable. Try again or continue without it.',code:'ai_unavailable'},503,'ai_unavailable')
  if(e instanceof RetryConflict)
   return reply({error:'That request ID was already used for a different action.',code:'retry_key_conflict'},409,'retry_key_conflict')
  if(retryOperation)
   return reply({error:'The result could not be confirmed. Recheck or retry this same action.',code:'operation_unconfirmed'},503,'operation_unconfirmed')
  if(e instanceof Error&&knownUserErrors.has(e.message))return reply({error:e.message,code:'request_rejected'},400,'request_rejected')
  return reply({error:'CrewPass could not complete this request. Try again.',code:'request_unavailable'},503,'request_unavailable')
 }
}
async function run(b:any,user:string,email:string,context?:{profiles:Record<string,any>[];memberships:Record<string,any>[];events:Record<string,any>[];registrations:Record<string,any>[]},emailCode=false){
 const {action,event}=b
 if(action==='team_help_list'||action==='team_help_respond')return teamHelp(b,user)
 if(['push_status','push_subscribe','push_unsubscribe'].includes(action))return phonePushAction(b,user)
 if(['organizer_invite_list','organizer_invite_create','organizer_invite_check','organizer_invite_accept','organizer_invite_revoke'].includes(action))return organizerInviteAction(b,user,email)
 // These are independent reads; only registration needs preloaded event and duplicate lookup.
 const [profiles,memberships,registrationEvent,registrationRows]=context?[context.profiles,context.memberships,context.events,context.registrations]:await Promise.all([
  rows('profiles',{id:user}),rows('memberships',{user}),
  action==='register'?rows('events',{id:required(event)}):Promise.resolve(undefined),
  action==='register'?rows('registrations',{event:required(event),user}):Promise.resolve(undefined)
 ])
 const me=profiles[0]
 const mine:Record<string,any>[]=memberships.map(m=>({...m,role:canonicalRole(m.role)}))
 async function profile(crew:boolean,validatedPhone?:string){
  const full_name=required(b.name),phone=validatedPhone??str(b.phone,18)
  if(action!=='create')check(full_name.split(/\s+/).length>=2,'Include your surname')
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
 if(action==='theme_draft'){
  if(event&&!mine.some(m=>m.event===event&&m.status==='approved'&&m.role==='organiser'))
   throw new AiError(403,'ai_role_required','Only the organizer can draft a theme for an existing event.')
  return withAiGuard({user,event,action,input:{themePrompt:b.themePrompt,previousPalettes:b.previousPalettes}},()=>themeDraft(b.themePrompt,user,logAiUsage(action),b.previousPalettes))
 }
 if(action==='create'){
  const {mode,methods,domains}=parseRegistrationAccess(b)
  const {experience,...details}=parseNewEvent(b)
  let phone:string
  try{phone=normalizeEventPhone(b.phoneCountry,b.phoneLocal)}catch(e){throw new RequestInputError(400,'invalid_event_phone',e instanceof Error?e.message:'Enter a valid phone number.')}
  const requestId=b.requestId===undefined?randomUUID():operationId(b.requestId)
  const full_name=required(b.name)
  const id=await createOwnedEvent(user,requestId,{full_name,email,phone},{...details,experience:{...experience,accessMode:mode},verification_methods:methods,allowed_email_domains:domains,teams:teamList(['Core',...str(b.teamNames,1800).split(',')]).slice(0,25)})
  return {id}
 }
 if(action==='list'){
  const ids=[...new Set([...mine.map(m=>m.event),...(event?[required(event)]:[])])]
  const events=(await Promise.all(ids.map(id=>rows('events',{id})))).flat().map(e=>{
   const {owner_id,...visible}=e
   if(mine.some(m=>m.event===e.id&&m.role==='organiser'&&m.status==='approved'))return {...visible,owner:owner_id===user}
   // Event links are navigable, not authorization to read organizer configuration.
   // Team labels are needed to request crew membership; state supplies eligibility text.
   const x=e.experience||{}
   return {id:e.id,name:e.name,date:e.date,start_time:e.start_time,venue:e.venue,
    teams:e.teams,experience:{accessMode:modeForEvent(e),endDate:x.endDate,theme:x.theme,logo:x.logo}}
  })
  return {events,me:await accountView(me,email),memberships:mine.map(({event,role,status})=>({event,role,status}))}
 }
 const ev=(registrationEvent??await rows('events',{id:required(event)}))[0]
 if(!ev&&isAiAction(action))throw new AiError(404,'ai_event_unavailable','That event is not available.')
 check(ev,'Unknown event link')
 const days=festivalDays(ev.date,ev.experience?.endDate)
 const teamChoices=teamList([...(ev.teams||[]),'Core'])
 const fromTeams=(candidate:unknown)=>{check(typeof candidate==='string','Choose a team');const found=teamChoices.find(t=>sameTeam(t,candidate));check(found,'Choose one of the event teams');return found}
 const member=mine.find(m=>m.event===event)
 if(['guest_invite_create','guest_invite_list','guest_invite_revoke','guest_invite_check'].includes(action))return guestInviteAction(b,event,user,member?.status==='approved'?member.role:'',Boolean(member))
 if(action==='crew_invite_link'){
  if(member?.status!=='approved'||member.role!=='organiser')throw new RequestInputError(403,'invite_forbidden','Only an organizer can create crew invitations.')
  const requested=b.role
  if(requested!=='lead'&&requested!=='coordinator')throw new RequestInputError(400,'invite_role_invalid','Choose lead or coordinator.')
  return {token:issueCrewInvite(event,requested,key())}
 }
 if(action==='join'){
  check(!member,'You already joined')
  const requested=b.requestedRole==='lead'?'lead':'coordinator'
  if(!verifyCrewInvite(b.crewInvite,event,requested,key()))throw new RequestInputError(403,'crew_invite_required','A valid crew invitation link is required. Ask the organizer for a new link.')
  const team=fromTeams(b.team||(!b.requestedRole?'Core':''))
  await profile(true)
  await insert('memberships',[{user,event,role:requested,status:'pending',designation:requested==='lead'?'Lead':'Coordinator',team}])
  return {ok:true}
 }
 const reg=async()=> (await rows('registrations',{event,user}))[0]
 if(action==='register'){
  check(!member||member.role==='attendee')
  check(!registrationRows?.[0],'Already registered')
  const accessError=accessBlock(ev,email,b.invite!==undefined)
  if(accessError)throw new RequestInputError(403,'participant_access_denied',accessError)
  const identityError=participantIdentityBlock(ev,email,emailCode)
  check(!identityError,identityError)
  const blocked=registrationBlock(ev.experience,email)
  check(!blocked,blocked)
  check(b.consent===true&&typeof b.image==='string'&&b.image.startsWith('data:image/jpeg;base64,/9j/')&&b.image.length<2000000,'Consent and a JPEG selfie are required')
  // Check invite syntax before any photo is uploaded.
  if(b.invite!==undefined)guestTokenHash(b.invite)
  const selfieBytes=await validateSelfie(b.image)
  const admission_days=days.length?selectedAdmissionDays(days,b.admissionDay):null
  await profile(false)
  let path=b.image
  if(!demo){
   path=event+'/'+randomUUID()+'.jpg'
   const {error}=await admin().storage.from('selfies').upload(path,selfieBytes,{contentType:'image/jpeg'})
   check(!error,'Selfie upload failed')
  }
  const method=ev.verification_methods.includes('any')?'any':ev.verification_methods[0]
  if(b.invite===undefined)await registerAttendee({event,user,method,path,days:admission_days})
  else await redeemGuestInvite(b.invite,event,user,method,path)
  return {ok:true}
 }
 const role=member?.status==='approved'?member.role:''
 if(action==='clone_event'){
  check(role==='organiser')
  return {id:await cloneEventTemplate(event,user,required(b.title),required(b.date))}
 }
 if(action==='workshop_change')return workshopChange(event,required(b.slot),user,b.op,b.seats)
 if(action==='announce'){
  check(role==='organiser')
  check(['participants','team','session'].includes(b.audience),'Choose a valid audience')
  const target=b.audience==='team'?fromTeams(b.target):b.audience==='session'?required(b.target):null
  if(b.audience==='session')check((await rows('schedule_items',{event,id:target}))[0]?.capacity,'Choose a workshop that can be booked')
  const body=str(b.body,600)
  check(body,'Enter an event update')
  await insert('event_announcements',[{event,author:user,audience:b.audience,target,title:required(b.title),body,created_at:new Date().toISOString()}])
  nudgePhonePush()
  return {ok:true}
 }
 async function announcements(){
  if(!role)return []
  const scopes:Array<{audience:string,target?:string}>=[]
  if(role==='attendee'&&await reg()){
   scopes.push({audience:'participants'})
   for(const b of await myWorkshops(event,user))if(b.status==='confirmed')scopes.push({audience:'session',target:b.slot})
  }
  else if(role!=='organiser'&&member?.team){
   const extras=role==='coordinator'?(await rows('coordinator_team_requests',{event,user,status:'approved'})).map(x=>x.team):[]
   for(const t of [member.team,...extras])scopes.push({audience:'team',target:t})
  }
  const filters=role==='organiser'?[{}]:scopes
  const data=(await Promise.all(filters.map(async filter=>{
   if(demo)return rows('event_announcements',{event,...filter})
   const result=await admin().from('event_announcements').select('id,audience,target,title,body,created_at').match({event,...filter}).order('created_at',{ascending:false}).limit(20)
   if(result.error)throw Error('Could not load event updates')
   return result.data
  }))).flat()
  return data.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,20).map(({id,title,body,created_at})=>({id,title,body,created_at}))
 }
 if(action==='registration_access_save'){
  check(role==='organiser')
  const {mode,methods,domains}=parseRegistrationAccess(b)
  await update('events',{id:event},{verification_methods:methods,allowed_email_domains:domains,experience:{...ev.experience,accessMode:mode}})
  return {ok:true}
 }
 if(action==='event_appearance_save'){
  check(role==='organiser')
  const appearance=parseExperience({...b,date:ev.date,endDate:'',pricingMode:'free'})
  await update('events',{id:event},{experience:{...ev.experience,description:appearance.description,gateLabel:appearance.gateLabel,theme:appearance.theme,logo:appearance.logo,published:appearance.published,publicSchedule:appearance.publicSchedule}})
  return {ok:true}
 }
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
 if(action==='team_review_page')return teamReviewPage(b,event,user,role,typeof member?.team==='string'?member.team:'')
 if(action==='team_progress'){
  check(['organiser','lead','coordinator'].includes(role))
  const ownTeam=typeof member?.team==='string'?member.team:''
  const reportTeams=role==='organiser'?teamChoices:ownTeam?[ownTeam]:[]
  const [page,reports]=await Promise.all([teamReviewPage(b,event,user,role,ownTeam),['organiser','lead'].includes(role)?teamProgressReports(event,user,role,ownTeam,teamChoices):[]])
  return {reports,teams:reportTeams,...page}
 }
 const manager=['organiser','lead'].includes(role)
 const crew=['organiser','lead','coordinator','gate'].includes(role)
 if(action==='state'&&!crew){
  const registered=role==='attendee'&&Boolean(await reg())
  const identityBlock=registered?'':participantIdentityBlock(ev,email,emailCode)
  return {member,registered,user,participantGate:identityBlock,
   updates:registered?await announcements():[],
   registrationBlock:registered?'':identityBlock||registrationBlock(ev.experience,email),
   inviteRequired:modeForEvent(ev)==='invite',
   schedule:registered?await rows('schedule_items',{event}):[],bookings:registered?await myWorkshops(event,user):[]}
 }
 if(action==='event_report'){
  check(role==='organiser')
  const [counts,teams,admissionCounts]=await Promise.all([
   entrySummary(event),reportTeamTotals(event,user,teamChoices),
   Promise.all(days.map(async day=>{
    if(demo)return {day,total:(await rows('registration_admissions',{event,admission_day:day})).length}
    const {count,error}=await admin().from('registration_admissions').select('id',{head:true,count:'exact'}).eq('event',event).eq('admission_day',day)
    if(error)throw Error('Could not load daily attendance')
    return {day,total:count??0}
   }))
  ])
  return {counts,admissionCounts:days.length?admissionCounts:[{day:ev.date,total:counts.admitted}],teams}
 }
 if(action==='schedule_save'){
  check(role==='organiser')
  const starts=new Date(b.starts_at),ends=new Date(b.ends_at)
  check(Number.isFinite(+starts)&&Number.isFinite(+ends)&&ends>starts,'End time must be after start time')
  const slot={title:required(b.title),team:required(b.team),venue:required(b.venue),starts_at:starts.toISOString(),ends_at:ends.toISOString()}
  if(b.id)await update('schedule_items',{event,id:required(b.id)},slot);else await insert('schedule_items',[{event,...slot}])
  return {ok:true}
 }
 if(action==='pass'){
  const r=context?context.registrations[0]:await reg()
  check(role==='attendee'&&r?.selfie_path)
  const eligible:string[]=days.length?(r.admission_days??days):[]
  const validUntil=eligible.at(-1)??ev.date
  const pass=issueEventPass(event,r.id,key(),validUntil)
  const checkedInToday=days.length>0&&(await rows('registration_admissions',{event,registration:r.id,admission_day:istDay()})).length>0
  const today=istDay()
  const entryDayAllowed=days.length?eligible.includes(today):today===ev.date
  const ticket={entry_day_allowed:entryDayAllowed,reference:r.id,name:me?.full_name||'Participant',registered_at:r.consent_at,event_name:ev.name,venue:ev.venue,event_date:ev.date,event_time:ev.start_time||null,admitted:!days.length&&Boolean(r.admitted_at),checked_in_today:checkedInToday,eligible_days:eligible, valid_until:validUntil,event_end_date:days.at(-1),brand_theme:ev.experience?.theme,logo_url:ev.experience?.logo,gate_label:ev.experience?.gateLabel,expired:Date.now()>=pass.expires}
  return {...(ticket.admitted||ticket.expired?{}:pass),ticket}
 }
 if(isAiAction(action)){
  const allowed=action==='ask'?['organiser','lead','coordinator'].includes(role):action==='plan'?role==='organiser':['organiser','lead'].includes(role)
  if(!allowed)throw new AiError(403,'ai_role_required','Your event role cannot use this AI tool.')
  const input=normalizeAiInput(b)
  return withAiGuard({user,event,action,input},async()=>{
   const context=await aiContext(async()=>{
    const scope=role==='organiser'?teamChoices:[member?.team,...(role==='coordinator'?(await approvedExtras()).filter(x=>x.user===user).map(x=>x.team):[])].filter(Boolean)
    const ownScope=(team:unknown)=>scope.some(t=>sameTeam(t,team))
    const payload={name:ev.name,date:ev.date,teams:scope}
    if(action==='plan')return {payload,modelTasks:[],people:[]}
    let source:Record<string,any>[]=[]
    if(action==='nudge'){
     const target=(await rows('tasks',{event,id:b.id}))[0]
     if(!target||(role!=='organiser'&&!ownScope(target.team)))throw new AiError(404,'ai_task_unavailable','That task is not available for follow-up.')
     const overdue=target.status==='stuck'||target.status!=='done'&&Date.parse(target.due_at)<Date.now()
     if(!overdue)throw new AiError(409,'ai_task_current','This task no longer needs follow-up.')
     source=[target]
    }else if(action==='ask'){
     if(role==='organiser')source=await rows('tasks',{event})
     else{
      const allowedTeams=teamChoices.filter(team=>ownScope(team))
      const scoped=await Promise.all([...allowedTeams.map(team=>rows('tasks',{event,team})),rows('tasks',{event,assignee:user})])
      source=[...new Map(scoped.flat().filter(t=>ownScope(t.team)||t.assignee===user).map(t=>[t.id,t])).values()]
     }
    }
    const members=(await crewMemberships(event)).filter(m=>m.status==='approved'&&canonicalRole(m.role)!=='attendee')
    const roster=members.filter(m=>role==='organiser'||ownScope(m.team)||m.user===user)
    const rowLimit=action==='voice'?24:80
    const selected=roster.slice(0,rowLimit)
    const names=await crewProfiles(selected.map(m=>m.user))
    const people=selected.map(({user,team,designation})=>({user,team,designation,name:names.get(user)?.full_name||'Crew member'}))
    const modelTasks=source.map(({id,title,description,team,due_at,status,assignee})=>({id,title,description,team,due_at,status,assignee:roster.some(m=>m.user===assignee)?assignee:null}))
    return {payload,modelTasks,people}
   })
   return suggest(b,context.payload,context.modelTasks,context.people,logAiUsage(action))
  })
 }
 const retryAction=['scan','override','message'].includes(action)
 if(retryAction&&!crew)throw new RequestInputError(403,'operation_role_required','Your event role cannot do this.')
 if(action==='state_page'&&!crew)throw new RequestInputError(403,'state_page_forbidden','Your event role does not have access to this view.')
 check(crew)
 if(action==='scan'||action==='override'){
  const override=action==='override'
  if(role!==(override?'lead':'gate'))throw new RequestInputError(403,'operation_role_required','Your event role cannot admit guests this way.')
  const attemptId=operationId(b.requestId)
  const note=override?operationText(b.reason,120,'Enter a reason of up to 120 characters.'):null
  const raw=override?operationText(b.id,120,'Choose an attendee first.'):operationText(b.token,1000,'Scan a CrewPass QR code first.')
  const fingerprint=createHash('sha256').update(JSON.stringify([action,raw,note])).digest('hex')
  const parsed=override?{id:raw,error:undefined}:verify(raw,event,key())
  const {result,registration}=await gateAttempt({event,actor:user,attemptId,fingerprint,registration:parsed.id,invalidResult:parsed.error,note,multiDay:days.length>0})
  if(!registration)return {result}
  const r=(await rows('registrations',{event,id:registration}))[0]
  if(!r)return {result}
  const [guests,image]=await Promise.all([rows('profiles',{id:r.user}),photo(r.selfie_path)])
  return {result,name:guests[0]?.full_name||'Attendee',image}
 }
 if(action==='state_page'){
  if(!['tasks','messages'].includes(b.section)||typeof b.cursor!=='string'||!b.cursor||b.cursor.length>500)
   throw new RequestInputError(400,'invalid_state_cursor','Choose a valid event page.')
  const {items,next}=await stateRowsPage(b.section,event,b.cursor,user)
  return {section:b.section,items:b.section==='messages'?[...items].reverse():items,next}
 }
 if(action==='lookup'){
  check(role==='lead'||role==='gate')
  return {guests:await lookupAttendees(event,user,b.query)}
 }
 const members=(await (action==='state'?scopedCrewMemberships(event,user):crewMemberships(event,role==='organiser'))).map((m):Record<string,any>=>({...m,role:canonicalRole(m.role)}))
 if(action==='approve'){
  check(role==='organiser'&&['lead','coordinator','gate'].includes(b.role))
  await update('memberships',{event,id:required(b.id),status:'pending'},{role:b.role,team:fromTeams(b.team),designation:required(b.designation),status:'approved'})
  return
 }
 const approved=members.filter(m=>m.status==='approved')
 const extraOwners=role==='lead'?(action==='state'?members.filter(m=>m.role==='coordinator'&&!sameTeam(m.team,member?.team)).map(m=>m.user):(await approvedExtras()).filter(x=>sameTeam(x.team,member?.team)).map(x=>x.user)):[]
 const canAssignMember=(m:Record<string,any>)=>role==='organiser'||sameTeam(m.team,member?.team)||m.role==='coordinator'&&extraOwners.includes(m.user)
 if(action==='assign'){
  check(manager&&(!b.leadOnly||role==='organiser')&&Array.isArray(b.tasks)&&b.tasks.length>0&&b.tasks.length<=40)
  const batch=b.tasks.map((t:any)=>{
   if(role==='lead')check(sameTeam(t.team,member?.team)&&approved.some(m=>m.user===t.assignee&&canAssignMember(m)),'Leads can assign tasks only within their team')
   check(approved.some(m=>m.user===t.assignee&&(!b.leadOnly||m.role==='lead'))||(!b.leadOnly&&!t.assignee&&role==='organiser'&&b.plan),b.leadOnly?'Choose an approved lead':'Choose an approved owner')
   return {event,title:required(t.title),description:str(t.description,800),team:required(t.team),assignee:t.assignee||null,due_at:new Date(t.due_at).toISOString(),status:'assigned'}
  })
  await insert('tasks',batch)
  nudgePhonePush()
  return
 }
 if(action==='state'){
  const [directoryProfiles,taskPage,messagePage,taskCounts,entry,updates,schedule,summary]=await Promise.all([
   crewProfiles(members.map(m=>m.user)),stateRowsPage('tasks',event,undefined,user),stateRowsPage('messages',event,undefined,user),
   stateTaskCounts(event,user),role==='organiser'?entrySummary(event):undefined,announcements(),
   role==='organiser'?rows('schedule_items',{event}):undefined,crewEventSummary(event,user)
  ])
  const directory=members.map(m=>{
   const p=directoryProfiles.get(m.user)
   return {...m,name:p?.full_name||'Crew member',phone:p?.phone||'',assignable:canAssignMember(m)}
  })
  return {user,member,directory,tasks:taskPage.items,messages:[...messagePage.items].reverse(),
   statePage:{tasks:taskPage.next,messages:messagePage.next},taskCounts,entry,updates,schedule,eventProgress:summary.teams,visibleTaskCount:summary.visible}
 }
 const task=typeof b.id==='string'&&b.id.length<=120?(await rows('tasks',{event,id:b.id}))[0]:undefined
 const mayManageTask=role==='organiser'||role==='lead'&&sameTeam(task?.team,member?.team)
 if(action==='status'){
  check(task&&(task.assignee===user||mayManageTask)&&['accepted','stuck','done'].includes(b.status))
  await update('tasks',{event,id:task.id},{status:b.status});nudgePhonePush();return
 }
 if(action==='owner'){
  check(mayManageTask&&task&&approved.some(m=>m.user===b.assignee&&canAssignMember(m)))
  await update('tasks',{event,id:task.id},{assignee:b.assignee,status:'assigned'});nudgePhonePush();return
 }
 if(action==='message'){
  const requestId=operationId(b.requestId)
  if(!task||!await canReadCrewTask(event,user,task))throw new RequestInputError(404,'operation_task_unavailable','That task is no longer available.')
  const body=operationText(b.body,800,'Enter a comment of up to 800 characters.')
  return saveTaskComment({event,task:task.id,author:user,body,requestId})
 }
 check(false)
}
