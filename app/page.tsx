'use client'
import {useEffect,useLayoutEffect,useState,useRef,type CSSProperties} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import dynamic from 'next/dynamic'
import {Ticket,LayoutGrid,Users,ScanLine,Sparkles,Plus,Phone,ArrowRight,CalendarDays,MapPin,Sun,Moon,Mic,Bell,Download,X,Copy,Clock3,MessageCircle,LogOut,Check,Send,AudioLines,ShieldCheck} from 'lucide-react'
import {ReceiptText,ChartNoAxesColumnIncreasing} from 'lucide-react'
import {AccountMenu,AvatarField} from './account-ui'
import {WorkspaceNavigation} from './workspace-navigation'
import {useSingleFlight} from './use-single-flight'
import {useWorkspacePages} from './use-workspace-pages'
import {ApiRequestError,useRetryableMutation} from './use-retryable-mutation'
import {EventExperienceFields} from './event-experience'
import {RegistrationAccessFields} from './registration-access'
import {modeForEvent,participantLoginHint,participantLoginBlock} from '../lib/registration-access.mjs'
import {createStateRefresh,stateDelayMs,stateMinIntervalMs,stateRealtimeTables} from '../lib/state-refresh.mjs'
import {EventUpdates,UpdateComposer} from './event-updates'
import {AcceptOrganizerInvite,OrganizerInvites} from './organizer-invites'
import {InviteLinks} from './invite-links'
import {clearOrganizerInvite,readOrganizerInvite} from '../lib/organizer-invite-link.mjs'
import {SpecialInvites,GuestInviteNotice,readGuestInvite,forgetGuestInvite} from './special-invites'
import {festivalDays} from '../lib/admission-days.mjs'
import {clearCrewOAuthInvite,crewInviteFromUrl,crewOAuthRedirect,restoreCrewOAuthInvite,revalidateRejectedSession,authFailureMessage,pastedInviteUrl} from '../lib/auth.mjs'
import {loginRoles,roleName,roleIntent,Timeline,type Slot} from './role-ui'
import {LandingIntro,DashTop,Metrics,Destinations,FocusQueue,NavigationIcons} from './dashboards'
const workspaceLoading=()=> <p role='status' className='workspace-loading'>Loading this section...</p>
const TeamHelp=dynamic(()=>import('./team-help').then(module=>module.TeamHelp),{loading:workspaceLoading})
const PhoneNotificationSettings=dynamic(()=>import('./phone-notifications').then(module=>module.PhoneNotificationSettings),{loading:workspaceLoading})
const EventPhone=dynamic(()=>import('./event-phone').then(module=>module.EventPhone),{loading:workspaceLoading})
const TeamProgress=dynamic(()=>import('./team-progress').then(module=>module.TeamProgress),{loading:workspaceLoading})
const SecondaryTeams=dynamic(()=>import('./secondary-teams').then(module=>module.SecondaryTeams),{loading:workspaceLoading})
const Billing=dynamic(()=>import('./billing').then(module=>module.Billing),{loading:workspaceLoading})
const EventReport=dynamic(()=>import('./event-report').then(module=>module.EventReport),{loading:workspaceLoading})
const WorkshopBookings=dynamic(()=>import('./workshops').then(module=>module.WorkshopBookings),{loading:workspaceLoading})
const Gate=dynamic(()=>import('./entry').then(module=>module.Gate),{loading:workspaceLoading})
const Pass=dynamic(()=>import('./entry').then(module=>module.Pass),{loading:workspaceLoading})
const Selfie=dynamic(()=>import('./entry').then(module=>module.Selfie),{loading:workspaceLoading})
type R=Record<string,any>
type VoiceSession={recorder?:MediaRecorder;stream?:MediaStream;timer?:ReturnType<typeof setTimeout>}
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
let browserClient:Promise<SupabaseClient>|undefined
function loadBrowserClient(){
 return browserClient??=import('@supabase/supabase-js').then(({createClient})=>
  createClient(url!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{flowType:'pkce'}})
 ).catch(error=>{browserClient=undefined;throw error})
}
const demo=!url&&process.env.NODE_ENV==='development'
const readDeadlineMs=7_000
const connectionMessage=()=>typeof navigator!=='undefined'&&!navigator.onLine
 ?'You’re offline. Connect to the internet and try again.'
 :'CrewPass couldn’t reach the server. Check your connection and try again.'
function requestMessage(error:unknown,fallback:string){
 if(error instanceof ApiRequestError)return error.message
 if(error instanceof SyntaxError)return 'CrewPass received an unreadable response. Check what changed before retrying.'
 if(error instanceof TypeError||(error instanceof Error&&['AbortError','TimeoutError','AuthRetryableFetchError'].includes(error.name)))return connectionMessage()
 return fallback
}
async function readWithinDeadline<T>(read:(signal:AbortSignal)=>Promise<T>,outer?:AbortSignal):Promise<T>{
 const controller=new AbortController()
 let timer:ReturnType<typeof setTimeout>|undefined
 let cancel=()=>{}
 try{
  return await Promise.race([
   new Promise<never>((_,reject)=>{
    cancel=()=>{controller.abort();reject(new DOMException('Read cancelled','AbortError'))}
    if(outer?.aborted){cancel();return}
    outer?.addEventListener('abort',cancel,{once:true})
    timer=setTimeout(()=>{controller.abort();reject(new DOMException('Read timed out','TimeoutError'))},readDeadlineMs)
   }),
   Promise.resolve().then(()=>{controller.signal.throwIfAborted();return read(controller.signal)})
  ])
 }finally{clearTimeout(timer);outer?.removeEventListener('abort',cancel)}
}
const statuses=['assigned','accepted','stuck','done']
const writes=new Set(['approve','assign','status','owner','message','join','register','create','profile','clone_event','workshop_change','announce','registration_access_save','event_appearance_save','team_extra_request','team_extra_decide','event_time_save','team_add','team_review_add','schedule_save','scan','override','guest_invite_create','guest_invite_revoke','organizer_invite_create','organizer_invite_accept','organizer_invite_revoke'])
const demoRoles=[['demo0','Organizer'],['demo1','Lead'],['demo3','Gate staff'],['demo4','Attendee'],['demo7','Coordinator']]
const local=(date:string)=>{const d=new Date(date);return isNaN(+d)?'':new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const scheduleTime=(date:string)=>new Date(Date.parse(date)+330*60_000).toISOString().slice(0,16)
const when=(s:string)=>new Date(s).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
const initials=(s:string)=>s.split(' ').map(x=>x[0]).slice(0,2).join('')
function Form({submit,children}:{submit:(v:any)=>any,children:React.ReactNode}){
 return <form onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)))}}>{children}</form>
}
export default function Home(){
 const [client,setClient]=useState<SupabaseClient|null>(null)
 const revalidation=useRef<{token:string,promise:Promise<void>}|null>(null)
 const [roleReady,setRoleReady]=useState(false)
 const [token,T]=useState(''),[events,E]=useState<R[]>([]),[event,V]=useState(''),[data,D]=useState<R>({}),[me,M]=useState<R>({})
 const [tab,setTab]=useState('Dashboard'),[modal,O]=useState(''),[error,F]=useState(''),[busy,W]=useState(false),[email,H]=useState(''),[ready,Y]=useState(false)
 const [sessionIssue,setSessionIssue]=useState(''),[sessionAttempt,retrySession]=useState(0)
 const [listIssue,setListIssue]=useState(''),[listAttempt,retryList]=useState(0)
 const [stateIssue,setStateIssue]=useState('')
 const [askFailure,setAskFailure]=useState<{text:string;message:string}|null>(null)
 const authResolved=useRef(false)
 const authUserId=useRef('')
 const [authMode,setAuthMode]=useState<'login'|'signup'|null>(null),[authReady,setAuthReady]=useState(false)
 const [resendAt,setResendAt]=useState(0),[otpClock,setOtpClock]=useState(0)
 const authFlight=useRef(false)
 const [participantPolicy,setParticipantPolicy]=useState<{event:string,mode:string,domains:string[]}|null>(null)
 const [policyIssue,setPolicyIssue]=useState('')
 const [policyAttempt,retryPolicy]=useState(0)
 useEffect(()=>{
  if(!email||!resendAt)return
  setOtpClock(Date.now());const timer=setInterval(()=>setOtpClock(Date.now()),1000)
  return()=>clearInterval(timer)
 },[email,resendAt])
 const resendIn=Math.max(0,Math.ceil((resendAt-otpClock)/1000))
 const [intent,setIntent]=useState(''),[demoLogin,setDemoLogin]=useState(false),[saved,setSaved]=useState(''),[slot,setSlot]=useState<Slot|null>(null)
 const [draft,A]=useState<R[]>([]),[answer,Q]=useState<R>({}),[selected,S]=useState(''),[filter,L]=useState('All'),[install,I]=useState<any>(),[dark,K]=useState(false),[link,J]=useState(''),[voicePhase,setVoicePhase]=useState<'idle'|'opening'|'recording'|'drafting'>('idle'),[search,U]=useState('')
 const [avatarDraft,setAvatarDraft]=useState<string|null>(null),[avatarBusy,setAvatarBusy]=useState(false)
 const [teamsRevision,refreshTeams]=useState(0)
 const [guestInvite,setGuestInvite]=useState(''),[guestValid,setGuestValid]=useState(false)
 const inviteRef=useRef('')
 const [crewInviteToken,setCrewInviteToken]=useState('')
 const [pastedInvite,setPastedInvite]=useState('')
 const [pasteIssue,setPasteIssue]=useState('')
 const eventListRefresh=useRef<ReturnType<typeof createStateRefresh>|null>(null)
 const [helpTarget,setHelpTarget]=useState('')
 const [helpLink,setHelpLink]=useState('')
 const [organizerInvite,setOrganizerInvite]=useState<{event:string;invite:string}|null>(null)
 function dismissOrganizerInvite(){clearOrganizerInvite(sessionStorage);setOrganizerInvite(null)}
 const ai=useSingleFlight()
 const modalRef=useRef('')
 const voice=useRef<VoiceSession|null>(null)
 const ev=events.find(e=>e.id===event),role=data.member?.status==='approved'?data.member.role:'',manager=['lead','organiser'].includes(role),org=role==='organiser'
 const currentAccess=modeForEvent(ev)
 const refreshState=useRef<ReturnType<typeof createStateRefresh>|null>(null),statePolicy=useRef({demo,role,registered:!!data.registered})
 statePolicy.current={demo,role,registered:!!data.registered}
 const workspaceScope=JSON.stringify([token,event,role,data.user,data.member?.id,data.member?.status,data.member?.team])
 const pages=useWorkspacePages(workspaceScope,data,api,()=>{void reloadState().catch(()=>{})})
 const {tasks,messages}=pages,people:R[]=data.directory||[],members=people.filter(m=>m.status==='approved'),pending=people.filter(m=>m.status==='pending')
 const tasksRemaining=Boolean(pages.next('tasks'))
 const person=(id:string)=>members.find(p=>p.user===id)
 const active=tasks.find(t=>t.id===selected),late=tasks.filter(t=>t.status==='stuck'||t.status!=='done'&&Date.parse(t.due_at)<Date.now())
 const notes=[...tasks.filter(t=>t.assignee===data.user&&t.status==='assigned').map(t=>({task:t.id,body:'Assigned to you · '+t.title})),...messages.filter(m=>m.author!==data.user&&(manager||tasks.some(t=>t.id===m.task&&t.assignee===data.user))).reverse()]
 function reloadState(){return refreshState.current?.refreshNow()??Promise.resolve()}
 function refreshMyEvents(){return eventListRefresh.current?.refreshNow()??Promise.resolve()}
 function openPastedInvite(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const url=pastedInviteUrl(pastedInvite,location.href)
  if(!url){setPasteIssue('Paste the complete CrewPass invitation link from your organizer.');return}
  setPasteIssue('');location.assign(url)
 }
 const inviteEntry=<form onSubmit={openPastedInvite} className="settings-actions"><label>Have an invitation?<input type="url" value={pastedInvite} onChange={e=>{setPastedInvite(e.target.value);setPasteIssue('')}} placeholder="Paste your full invitation link" required maxLength={1000}/></label><button type="submit" className="soft">Open invitation</button>{pasteIssue&&<p role="alert">{pasteIssue}</p>}</form>
 async function api(action:string,body:R={},signal?:AbortSignal){
  const release=writes.has(action)?refreshState.current?.pause():undefined
  const engine=refreshState.current
  try{
   const r=await fetch('/api',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,event,...body}),signal})
   if(!r.ok){
    const error=await r.json().catch(()=>null)
    if(r.status===401&&error?.code==='session_ended'&&client&&!signal?.aborted&&revalidation.current?.token!==token){
     const promise=(async()=>{
      if(await revalidateRejectedSession(client.auth,token)==='ended')F('Your session ended. Sign in again to continue.')
     })().catch(()=>{}).finally(()=>{if(revalidation.current?.promise===promise)revalidation.current=null})
     revalidation.current={token,promise}
    }
    throw new ApiRequestError(typeof error?.error==='string'?error.error:'Could not complete the request.',r.status)
   }
   const result=await r.json()
   if(engine&&engine===refreshState.current&&(action==='status'||action==='owner')&&typeof body.id==='string'){
    const patch=action==='status'?{status:body.status}:{assignee:body.assignee}
    pages.patchTask(body.id,patch)
    D(current=>Array.isArray(current.tasks)?{...current,tasks:current.tasks.map((task:R)=>task.id===body.id?{...task,...patch}:task)}:current)
   }
   return result
  }finally{release?.()}
 }
 async function work(fn:()=>Promise<any>){F('');W(true);try{await fn()}catch(e){F(requestMessage(e,e instanceof Error?e.message:'Please try again.'))}finally{W(false)}}
 async function authWork(fn:()=>Promise<void>){
  if(authFlight.current)return
  authFlight.current=true
  try{await work(fn)}finally{authFlight.current=false}
 }
 async function sendCode(address:string){
  if(!authReady||!client)return
  await authWork(async()=>{
   if(event&&['attendee','guest'].includes(link)){
    const current=await getParticipantPolicy(event)
    setParticipantPolicy(current)
    const blocked=participantLoginBlock(current,address)
    if(blocked)throw Error(blocked)
   }
   const {error}=await client.auth.signInWithOtp({email:address,options:{shouldCreateUser:authMode==='signup',emailRedirectTo:location.origin+'/'}})
   if(error)throw Error(authFailureMessage(error,'send'))
   H(address);const now=Date.now();setOtpClock(now);setResendAt(now+60000)
  })
 }
 function stopVoice(){
  const session=voice.current
  voice.current=null
  if(!session)return
  if(session.timer)clearTimeout(session.timer)
  if(session.recorder){
   session.recorder.ondataavailable=null
   session.recorder.onstop=null
   session.recorder.onerror=null
   if(session.recorder.state!=='inactive')session.recorder.stop()
  }
  session.stream?.getTracks().forEach(t=>t.stop())
 }
 function clearAiView(){setAskFailure(null);ai.cancel();stopVoice();setVoicePhase('idle');Q({});A([])}
 function B(next:string){if(next!==tab){clearAiView();setTab(next)}}
 useLayoutEffect(()=>{
  clearAiView()
  return stopVoice
 },[token,event,role,data.user])
 async function runAi(action:string,body:R,apply:(x:R)=>void){
  const request=ai.begin()
  if(!request)return
  F('')
  if(action==='ask')setAskFailure(null)
  try{
   const result=await api(action,body,request.signal)
   if(ai.isCurrent(request))apply(result)
  }catch(error){
   if(ai.isCurrent(request)){
    const message=requestMessage(error,'Could not complete the request. Please try again.')
    if(action==='ask')setAskFailure({text:String(body.text),message})
    else F(message)
   }
  }finally{ai.finish(request)}
 }
 function open(name=''){modalRef.current=name;clearAiView();if(name==='Profile'){setAvatarDraft(null);setAvatarBusy(false)}O(name);F('')}
 function choose(id:string){setHelpTarget('');setHelpLink('');J('');setCrewInviteToken('');inviteRef.current='';setGuestInvite('');setGuestValid(false);V(id);B('Dashboard');D({});L('All');open();history.replaceState(null,'',id?'/?event='+id:'/')}
 useEffect(()=>{
  const restored=restoreCrewOAuthInvite(location.href,sessionStorage)
  if(restored.href!==location.href)history.replaceState(null,'',restored.pathname+restored.search+restored.hash)
  const p=restored.searchParams;const help=p.get('help')||'';if(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(help))setHelpLink(help);V(p.get('event')||'');J(p.get('join')||'');setCrewInviteToken(crewInviteFromUrl(restored.href)?.crewInvite||'');if(p.get('join')==='guest'){inviteRef.current=readGuestInvite(new URL(location.href));setGuestInvite(inviteRef.current)}
  function checkOrganizerInvite(){
   const result=readOrganizerInvite(location.href,sessionStorage)
   setOrganizerInvite(result.pending)
   if(result.scrub)history.replaceState(null,'',location.pathname+location.search)
   if(result.invalid)F('That co-organizer link is incomplete. Ask the event owner for a new link.')
   if(result.pending){setIntent('organiser');V('');J('')}
   return Boolean(result.pending)
  }
  const initialOrganizerInvite=checkOrganizerInvite()
  const onInviteHash=()=>{if(location.hash.startsWith('#co-organizer=')){checkOrganizerInvite();return}const u=new URL(location.href);if(u.searchParams.get('join')==='guest'&&u.hash){const next=readGuestInvite(u);if(next!==inviteRef.current){inviteRef.current=next;setGuestValid(false);setGuestInvite(next)}}}
  window.addEventListener('hashchange',onInviteHash)
  K(localStorage.theme==='dark')
  if(!initialOrganizerInvite){
   const join=p.get('join')||''
   const crewInvite=crewInviteFromUrl(restored.href)
   setIntent(current=>crewInvite?(crewInvite.join==='lead'?'lead':'coordinator'):['guest','attendee'].includes(join)?'attendee':current||roleIntent(sessionStorage.loginRole))
  }
  setRoleReady(true)
  if(demo)T(sessionStorage.role||'')
  if(!url)setAuthReady(true)
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
  const offer=(e:Event)=>{e.preventDefault();I(e)};window.addEventListener('beforeinstallprompt',offer)
  return ()=>{window.removeEventListener('beforeinstallprompt',offer);window.removeEventListener('hashchange',onInviteHash)}
 },[])
 useEffect(()=>{
  if(!url||client)return
  const attempt=new AbortController()
  const message=()=>!navigator.onLine?connectionMessage():"CrewPass couldn't check your session. Try again to continue."
  setSessionIssue('')
  if(!navigator.onLine)setSessionIssue(message())
  else void readWithinDeadline(loadBrowserClient,attempt.signal).then(next=>{
   if(!attempt.signal.aborted)setClient(next)
  }).catch(()=>{if(!attempt.signal.aborted)setSessionIssue(message())})
  return ()=>attempt.abort()
 },[client,sessionAttempt])
 useEffect(()=>{
  if(!client)return
  const sub=client.auth.onAuthStateChange((event,s)=>{
   const uid=s?.user.id||''
   if(authUserId.current&&uid!==authUserId.current){D({});M({});E([]);Y(false);B('Dashboard')}
   authUserId.current=uid
   authResolved.current=true;setSessionIssue('');T(s?.access_token||'');setAuthReady(true)
   if(!s){D({});M({});E([]);Y(false);if(event!=='INITIAL_SESSION'){H('');setAuthMode(null)}}
  })
  return ()=>sub.data.subscription.unsubscribe()
 },[client])
 useEffect(()=>{
  if(!client||authReady)return
  const attempt=new AbortController()
  setSessionIssue('')
  const message=()=>!navigator.onLine?connectionMessage():'CrewPass couldn’t check your session. Try again to continue.'
  if(!navigator.onLine)setSessionIssue(message())
  else void readWithinDeadline(()=>client.auth.getSession(),attempt.signal).then(({data,error})=>{
   if(attempt.signal.aborted||authResolved.current)return
   if(error){setSessionIssue(message());return}
   authUserId.current=data.session?.user.id||'';authResolved.current=true;setSessionIssue('');T(data.session?.access_token||'');setAuthReady(true)
  }).catch(()=>{if(!attempt.signal.aborted&&!authResolved.current)setSessionIssue(message())})
  return ()=>attempt.abort()
 },[client,authReady,sessionAttempt])
 useEffect(()=>{
  if(!token){setListIssue('');return}
  let live=true
  setListIssue('')
  const engine=createStateRefresh({
   refresh:async(signal:AbortSignal)=>{
    if(!navigator.onLine)throw new TypeError('Offline')
    const x=await readWithinDeadline(active=>api('list',{},active),signal)
    if(!live||signal.aborted)return
    if(!Array.isArray(x.events))throw Error('Missing event list')
    E(x.events);M(x.me||{});Y(true);setListIssue('')
    if(!event&&x.events.length){const preferred=x.events.find((e:R)=>x.memberships?.some((m:R)=>m.event===e.id&&m.status==='approved'&&m.role===intent));V((preferred||x.events[0]).id)}
   },
   delay:()=>demo?10000:60000,minInterval:()=>5000,
   visible:()=>document.visibilityState!=='hidden',
   onError:error=>{if(live)setListIssue(requestMessage(error,'Could not load your events. Please try again.'))}
  })
  eventListRefresh.current=engine
  void engine.trigger()
  const focus=()=>void engine.trigger(true),visibility=()=>void engine.visibilityChanged()
  window.addEventListener('focus',focus);window.addEventListener('pageshow',focus);document.addEventListener('visibilitychange',visibility)
  return ()=>{live=false;engine.stop();if(eventListRefresh.current===engine)eventListRefresh.current=null;window.removeEventListener('focus',focus);window.removeEventListener('pageshow',focus);document.removeEventListener('visibilitychange',visibility)}
 },[token,event,listAttempt])
 useEffect(()=>{
  const offline=()=>{
   if(!authReady)setSessionIssue(connectionMessage())
   if(token&&!ready)setListIssue(connectionMessage())
   if(token&&event)setStateIssue(connectionMessage())
  }
  const online=()=>{
   if(!authReady)retrySession(v=>v+1)
   if(token){retryList(v=>v+1);void reloadState().catch(()=>{})}
  }
  window.addEventListener('offline',offline);window.addEventListener('online',online)
  return ()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online)}
 },[authReady,token,event,ready])
 useLayoutEffect(()=>{
  setStateIssue('')
  if(!event||!token)return
  let live=true
  const load=async(signal:AbortSignal)=>{
   if(!navigator.onLine)throw new TypeError('Offline')
   const x=await readWithinDeadline(deadline=>api('state',{},deadline),signal)
   if(live&&!signal.aborted){statePolicy.current={demo,role:x.member?.status==='approved'?x.member.role:'',registered:!!x.registered};D(x);setStateIssue('')}
  }
  const engine=createStateRefresh({refresh:load,delay:()=>stateDelayMs(statePolicy.current),minInterval:()=>stateMinIntervalMs(statePolicy.current),visible:()=>document.visibilityState!=='hidden',onError:e=>{if(live)setStateIssue(requestMessage(e,'Could not refresh this event. Please try again.'))}})
  refreshState.current=engine
  void engine.trigger()
  const visibility=()=>void engine.visibilityChanged(),focus=()=>void engine.trigger()
  document.addEventListener('visibilitychange',visibility);window.addEventListener('focus',focus)
  return ()=>{live=false;engine.stop();if(refreshState.current===engine)refreshState.current=null;document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',focus)}
 },[event,token])
 useEffect(()=>{
  if(!event||!token||!client||!data.user)return
  const tables=stateRealtimeTables(role)
  if(!tables.length)return
  const channel=client.channel('event-'+event)
  for(const table of tables)channel.on('postgres_changes',{event:'*',schema:'public',table,filter:'event=eq.'+event},()=>void refreshState.current?.trigger(true))
  channel.subscribe()
  return ()=>{void client.removeChannel(channel)}
 },[event,token,role,data.user])
 useEffect(()=>{
  if(!modal)return
  const dialog=document.getElementById('workspace-dialog')
  if(!dialog)return
  const prior=document.activeElement instanceof HTMLElement?document.activeElement:null
  const root=document.body,previousOverflow=root.style.overflow
  root.style.overflow='hidden'
  const title=document.getElementById('dialog-title')
  title?.focus()
  const handle=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();open();return}
   if(e.key!=='Tab')return
   const stops=Array.from(dialog.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')).filter(el=>el.getClientRects().length>0)
   if(!stops.length){e.preventDefault();title?.focus();return}
   const first=stops[0],last=stops.at(-1)!
   if(e.shiftKey&&(document.activeElement===first||document.activeElement===title)){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
  document.addEventListener('keydown',handle)
  return()=>{document.removeEventListener('keydown',handle);root.style.overflow=previousOverflow;if(prior?.isConnected)prior.focus({preventScroll:true})}
 },[modal])
 const save=(action:string,v:R={})=>work(async()=>{const x=await api(action,v);if(x.id)choose(x.id);else{await reloadState();if(action==='join'||action==='register')await refreshMyEvents().catch(()=>{});open()}})
 const profile=<><label>Full name and surname<input name="name" defaultValue={me.full_name} required placeholder="Aditi Sen"/></label><label>Phone number<input type="tel" name="phone" defaultValue={me.phone} required placeholder="+91…"/></label></>
 const leads=members.filter(m=>m.role==='lead'),myTasks=tasks.filter(t=>t.assignee===data.user)
 const guestPath=link==='guest'
 const requestedCrewRole=link==='lead'?'lead':link==='crew'||link==='coordinator'?'coordinator':intent
 const crewInviteFlow=Boolean(event&&['crew','lead','coordinator'].includes(link))
 const participantInviteFlow=Boolean(event&&['attendee','guest'].includes(link))
 async function getParticipantPolicy(id:string,signal?:AbortSignal){
  return readWithinDeadline(async active=>{
   const result=await fetch('/api/participant-access?event='+encodeURIComponent(id),{cache:'no-store',signal:active})
   if(!result.ok)throw Error('Could not check the event email requirements. Ask the organizer or try again.')
   const value=await result.json()
   if(!['any','domains','invite'].includes(value.mode)||!Array.isArray(value.domains)||value.domains.some((d:unknown)=>typeof d!=='string'))throw Error('Could not check the event email requirements. Try again.')
   return {event:id,mode:value.mode as string,domains:value.domains as string[]}
  },signal)
 }
 useEffect(()=>{
  setParticipantPolicy(null);setPolicyIssue('')
  if(!participantInviteFlow)return
  const abort=new AbortController()
  void getParticipantPolicy(event,abort.signal).then(policy=>{if(!abort.signal.aborted)setParticipantPolicy(policy)}).catch(()=>{if(!abort.signal.aborted)setPolicyIssue('Could not check the event email requirements. Try again.')})
  return ()=>abort.abort()
 },[event,participantInviteFlow,policyAttempt])
 const currentParticipantPolicy=participantPolicy?.event===event?participantPolicy:null
 const participantHint=currentParticipantPolicy?participantLoginHint(currentParticipantPolicy):''
 const joiningCrew=!guestPath&&(['crew','lead','coordinator'].includes(link)||!link&&['lead','coordinator'].includes(intent))
 const teamChoices:string[]=ev?.teams?.length?ev.teams:['Core']
 const sameCurrentTeam=(team:string)=>Boolean(team&&data.member?.team&&team.trim().toLowerCase()===String(data.member.team).trim().toLowerCase())
 const managerCanEditActive=org||role==='lead'&&sameCurrentTeam(active?.team)
 const teamOpts=teamChoices.map(t=><option key={t}>{t}</option>)
 const peopleOptions=<><option value="">Choose owner</option>{(modal==='Assign to a lead'?leads:role==='lead'?members.filter(m=>m.assignable):members).map(m=><option value={m.user} key={m.id}>{m.name} · {m.team}</option>)}</>
 function review(x:R){Q(x);A(x.tasks.map((t:R)=>({...t,team:role==='lead'?data.member?.team:t.team,due_at:local(t.due_at)})))}
 async function record(){
  const existing=voice.current
  if(existing){
   const rec=existing.recorder
   if(rec?.state==='recording'){
    setVoicePhase('drafting')
    rec.stop()
   }
   return
  }
  const request=ai.begin()
  if(!request)return
  const session:VoiceSession={}
  voice.current=session
  F('');setVoicePhase('opening')
  const fail=(error:unknown)=>{
   if(!ai.isCurrent(request))return
   stopVoice();setVoicePhase('idle')
   F(error instanceof Error?error.message:'Could not record the voice note.')
   ai.finish(request)
  }
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true})
   if(voice.current!==session||!ai.isCurrent(request)){stream.getTracks().forEach(t=>t.stop());return}
   session.stream=stream
   const rec=session.recorder=new MediaRecorder(stream),chunks:Blob[]=[]
   rec.ondataavailable=e=>chunks.push(e.data)
   rec.onerror=()=>fail(Error('Could not record the voice note.'))
   rec.onstop=()=>{
    if(session.timer)clearTimeout(session.timer)
    stream.getTracks().forEach(t=>t.stop())
    session.stream=undefined
    if(voice.current!==session||!ai.isCurrent(request))return
    setVoicePhase('drafting')
    const f=new FileReader()
    f.onerror=()=>fail(f.error)
    f.onload=async()=>{
     if(voice.current!==session||!ai.isCurrent(request))return
     try{
      const result=await api('voice',{audio:String(f.result).split(',')[1],mime:rec.mimeType.split(';')[0]},request.signal)
      if(ai.isCurrent(request))review(result)
     }catch(error){fail(error)}
     finally{
      if(ai.isCurrent(request)){stopVoice();setVoicePhase('idle');ai.finish(request)}
     }
    }
    f.readAsDataURL(new Blob(chunks))
   }
   rec.start();setVoicePhase('recording')
   session.timer=setTimeout(()=>{if(rec.state==='recording'){setVoicePhase('drafting');rec.stop()}},45000)
  }catch(error){fail(error)}
 }
 const commentScope=JSON.stringify([token,event,role,data.user,selected])
 const createEventAttempt=useRetryableMutation<R>(15000,JSON.stringify([token,modal]))
 const sendCreateEvent=(attempt:{payload:R;requestId:string},signal:AbortSignal)=>api('create',{...attempt.payload,requestId:attempt.requestId},signal).then(result=>{if(typeof result?.id!=='string'||!result.id)throw Error('Could not confirm event creation');return result})
 const acceptCreatedEvent=(result:{id:string})=>choose(result.id)
 const comment=useRetryableMutation<{id:string;body:string}>(8500,commentScope)
 const [commentDraft,setCommentDraft]=useState<string|null>(null)
 useLayoutEffect(()=>{setCommentDraft(null)},[commentScope])
 async function sendComment(attempt:{payload:{id:string;body:string};requestId:string},signal:AbortSignal){
  const reply=await api('message',{...attempt.payload,requestId:attempt.requestId},signal)
  if(typeof reply?.id!=='string'||!reply.id)throw Error('Could not confirm the update.')
  return reply
 }
 function commentSent(origin:string){
  setCommentDraft(null);setSaved('Update sent.')
  if(modalRef.current===origin)open()
  void reloadState().catch(()=>{})
 }
 function commentForm(origin:string,example?:string){
  const pending=comment.phase!=='idle'
  const value=comment.payload?.body??commentDraft??example??''
  return <>
   <Form submit={v=>comment.start({id:selected,body:String(v.body||'')},sendComment,()=>commentSent(origin))}>
    {example===undefined?<input required name="body" maxLength={800} disabled={pending} placeholder="Write an update" value={value} onChange={e=>setCommentDraft(e.target.value)}/>:<textarea name="body" maxLength={800} value={value} disabled={pending} onChange={e=>setCommentDraft(e.target.value)} required/>}
    <button className="primary" disabled={pending} aria-busy={comment.phase==='sending'}>{example===undefined?'Send update':'Approve and send'}</button>
   </Form>
   {comment.phase==='recheck'&&<div><p role="status">Update not confirmed. Retry the same update to avoid posting it twice.</p><button type="button" className="soft" onClick={()=>void comment.retry(sendComment,()=>commentSent(origin))}>Retry update</button></div>}
   {comment.error&&<p role="alert">{comment.error}</p>}
  </>
 }
 const card=(t:R)=><button key={t.id} className="card" onClick={()=>{S(t.id);open('Task details')}}>
  <div className="row"><small className="tag">{t.team}</small><span className="muted"><MessageCircle size={14}/> {messages.filter(m=>m.task===t.id).length}</span></div>
  <strong>{t.title}</strong><div className="row"><span className="name"><i>{initials(person(t.assignee)?.name||'?')}</i>{person(t.assignee)?.name.split(' ')[0]||'Open'}</span><small className={late.some(item=>item.id===t.id)?'late':''}><Clock3 size={13}/>{when(t.due_at)}</small></div></button>
 useEffect(()=>{L(role==='coordinator'?'Mine':role==='lead'?(data.member?.team||'All'):'All')},[role,event,data.member?.team])
 const canViewBilling=Boolean(ev)&&['organiser','lead','coordinator'].includes(role)
 const tabs=role==='gate'?['Dashboard','Gate','Crew']:['Dashboard','Board','Crew','Assistant',...(role==='lead'?['Gate']:[]),...(org||role==='lead'?['Progress']:role==='coordinator'?['My teams','Team reviews']:[]),...(canViewBilling?['Billing']:[])]
 const waitingForEventRole=Boolean(event&&!data.user)
 const canCreateEvent=!crewInviteFlow&&!participantInviteFlow&&(org||(!waitingForEventRole&&!role&&(!intent||intent==='organiser')))
 const crew=!!data.directory
 const participantGate=Boolean(event&&data.user&&!crew&&!data.registered&&!joiningCrew&&data.participantGate&&(participantInviteFlow||intent==='attendee'))
 async function changeParticipantAccount(){
  if(demo){sessionStorage.removeItem('role');T('');D({});M({});E([]);Y(false);return}
  if(client)await work(async()=>{setIntent('attendee');sessionStorage.loginRole='attendee';const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;D({});M({});E([]);Y(false)})
 }
 function openTeamHelp(target=''){setHelpTarget(target);open('Team help')}
 useEffect(()=>{if(helpLink&&crew&&event&&!demo){openTeamHelp(helpLink);setHelpLink('')}},[helpLink,crew,event])
 const doneCount=data.taskCounts?.done??tasks.filter(t=>t.status==='done').length
 const totalCount=data.taskCounts?.total??tasks.length
 const myCount=data.taskCounts?.mine??myTasks.length
 function pageControl(section:'tasks'|'messages'){
  const pending=pages.extras[section].loading,more=pages.next(section),error=pages.extras[section].error
  return (more||error)?<div className="actions">{more&&<button type="button" className="soft" disabled={pending} aria-busy={pending} onClick={()=>void pages.load(section)}>{pending?'Loading.':section==='tasks'?'Load more tasks':'Load older updates'}</button>}{error&&<p role="alert">{error}</p>}</div>:null
 }
 const openTask=(id:string)=>{S(id);open('Task details')}
 return <div className={dark?'app dark':'app'} data-role={role||undefined} data-signed-in={token?'yes':undefined}>
 <header><div className="wrap row"><b className="logo"><img className="crewpass-wordmark" src="/crewpass-brand.webp" alt="CrewPass" width="1074" height="181"/></b><div className="actions">
 {token?<AccountMenu role={roleName(role)} name={me.full_name||undefined} photo={me.avatar_url} dark={dark} notificationCount={crew?notes.length:0}
  profile={()=>open('Profile')} settings={()=>open('Settings')} install={()=>install?install.prompt():open('Install CrewPass')}
  theme={()=>{localStorage.theme=dark?'light':'dark';K(!dark)}} notifications={crew?()=>open('Notifications'):undefined}
  exitLabel={demo?'Exit demo':'Sign out'} signout={()=>{open();setSaved('');if(demo){setDemoLogin(false);sessionStorage.removeItem('role');T('');D({});M({});E([]);Y(false);B('Dashboard')}else if(client)work(async()=>{const {disconnectDevicePush}=await import('./phone-notifications');await Promise.race([disconnectDevicePush(api).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,2500))]);const {error}=await client!.auth.signOut();if(error)throw error})}}/>:<>
 <button title="Install" onClick={()=>install?install.prompt():open('Install CrewPass')}><Download/></button><button title="Theme" onClick={()=>{localStorage.theme=dark?'light':'dark';K(!dark)}}>{dark?<Sun/>:<Moon/>}</button></>}
 </div></div></header>
 {busy&&<div className="loading"/>}
 {error&&<div className="error request-toast"><span role="alert">{error}</span><button type="button" aria-label="Dismiss message" onClick={()=>F('')}><X aria-hidden="true"/></button></div>}
 <main className="wrap">
 {saved&&token&&<div className="signin-strip" role="status">{saved}<button onClick={()=>setSaved('')}>Dismiss</button></div>}
 {!token?
 <div className="landing-grid"><LandingIntro/><section className="panel narrow auth-welcome landing-auth" id="crewpass-access" aria-labelledby="auth-title" tabIndex={-1}>
 <div>
 <h2 id="auth-title">{email?'Check your email':authMode==='login'?'Log in to CrewPass':authMode==='signup'?'Create your CrewPass account':'Access CrewPass'}</h2>
 <p>{email?`Enter the one-time code sent to ${email}.`:authMode?'Use an email code to continue. No password needed.':''}</p>
 </div>
 {!authReady&&<section aria-label="CrewPass session">{sessionIssue?<div className="request-recovery"><p role="alert">{sessionIssue}</p><button type="button" className="soft" onClick={()=>retrySession(v=>v+1)}>Retry session</button></div>:<p role="status">Checking your session...</p>}</section>}
 {organizerInvite&&!email&&<p>Sign in with the email the event owner invited to accept co-organizer access.</p>}
 {!email&&crewInviteFlow&&<p>Sign in to request to join this event as {requestedCrewRole==='lead'?'a lead':'a coordinator'}.</p>}
  {!email&&participantInviteFlow&&<div role="status"><p>Participant invitation. Use an email address permitted by the organizer.</p>{participantHint?<p><strong>{participantHint}</strong></p>:policyIssue?<><p role="alert">{policyIssue}</p><button type="button" className="soft" onClick={()=>retryPolicy(v=>v+1)}>Retry email requirements</button></>:<p>Checking event email requirements...</p>}</div>}
 {!email&&!organizerInvite&&!crewInviteFlow&&!participantInviteFlow&&<fieldset className="role-choice-set" disabled={!roleReady}><legend>Choose your role</legend><div className="role-choice-grid">{loginRoles.map(([id,label,detail])=><label className={intent===id?'chosen':''} key={id}><input type="radio" name="login-role" checked={intent===id} onChange={()=>{setIntent(id);sessionStorage.loginRole=id;F('')}}/><span><b>{label}</b><small>{detail}</small></span></label>)}</div><small className="access-note"><ShieldCheck aria-hidden="true"/><span>Choosing a role doesn’t grant access to an event.</span></small></fieldset>}
 {!authMode?<div className="auth-choices">
 <button className="primary" type="button" disabled={!intent} onClick={()=>{F('');setAuthMode('login')}}>Log in<ArrowRight/></button>
 <button className="soft" type="button" disabled={!intent} onClick={()=>{F('');setAuthMode('signup')}}>Sign up</button>
 </div>:<><Form submit={v=>{
  if(!authReady||!client)return
  if(email){void authWork(async()=>{const {error}=await client.auth.verifyOtp({email,token:String(v.code).trim(),type:'email'});if(error)throw Error(authFailureMessage(error,'verify'))})}
  else void sendCode(String(v.email).trim())
 }}>
 {email?<label>One-time code<input key="otp" name="code" required inputMode="numeric" pattern="[0-9]{6,10}" maxLength={10} autoComplete="one-time-code" autoFocus/></label>:<label>Email address<input key="email" type="email" required name="email" autoComplete="email" placeholder="you@example.com" autoFocus/></label>}
 <button className="primary" disabled={busy||!authReady||!client||(!email&&participantInviteFlow&&!currentParticipantPolicy)}>{email?'Verify code':'Email me a code'}<ArrowRight/></button>
 {!url&&<small>Live email sign-in is not connected here.</small>}
 </Form>{email&&<button className="soft" type="button" disabled={busy||resendIn>0} onClick={()=>void sendCode(email)}>{resendIn>0?'Resend code in '+resendIn+'s':'Resend code'}</button>}<button className="auth-back" type="button" disabled={busy} onClick={()=>{F('');if(email){H('');setResendAt(0)}else setAuthMode(null)}}>{email?'Change email':'Back'}</button></>}
 {!email&&!organizerInvite&&!crewInviteFlow&&!participantInviteFlow&&inviteEntry}
 {!email&&intent==='attendee'&&<small>Email-code sign-in is required to get a participant pass.</small>}
 {!email&&intent!=='attendee'&&!participantInviteFlow&&<button className="soft" type="button" disabled={busy||!authReady||!client||!intent} onClick={()=>work(async()=>{
  if(!authReady||!client)return
  try{
   const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:crewOAuthRedirect(location.href,sessionStorage)}})
   if(error)throw error
  }catch(error){clearCrewOAuthInvite(sessionStorage);throw Error(authFailureMessage(error,'google'))}
 })}>Continue with Google</button>}
 {demo&&<div className="auth-demo"><small>The demo uses sample data.</small>
 {!demoLogin?<button type="button" onClick={()=>{F('');setDemoLogin(true)}}>Explore demo<ArrowRight/></button>:<Form submit={v=>{
  if(!intent){F('Choose a demo role first.');return}
  if(v.id!=='demo@crewpass.test'||v.password!=='CrewPassDemo!'){F('Use the demo ID and password shown below.');return}
  const assigned=({lead:'demo1',attendee:'demo4',coordinator:'demo7',organiser:'demo0'} as Record<string,string>)[intent]
  F('');setAuthMode(null);sessionStorage.role=assigned;T(assigned)
 }}><small>Demo ID: <b>demo@crewpass.test</b> · Password: <b>CrewPassDemo!</b></small><label>Demo ID<input name="id" required autoComplete="off"/></label><label>Demo password<input name="password" type="password" required autoComplete="off"/></label><button className="primary">Enter demo</button></Form>}</div>}
 </section></div>:
 organizerInvite?<AcceptOrganizerInvite key={token+':'+organizerInvite.event+':'+organizerInvite.invite} pending={organizerInvite} api={api} name={me.full_name}
  cancel={dismissOrganizerInvite} onOpen={()=>{const id=organizerInvite.event;dismissOrganizerInvite();setIntent('organiser');sessionStorage.loginRole='organiser';choose(id);retryList(n=>n+1);setSaved('Co-organizer access confirmed.')}}/>:
 participantGate?<section className="panel narrow" aria-labelledby="participant-access-title"><h2 id="participant-access-title">Participant access required</h2><p role="alert">{data.participantGate} {participantHint}</p><p>{me.email?'Signed in as '+me.email:'Your current account cannot register for this event.'}</p><button type="button" className="primary" disabled={busy} onClick={()=>void changeParticipantAccount()}>Use a different email</button><small>The invitation is still open. Sign in using an approved email and its one-time code.</small></section>:
 <div className="workspace-layout" data-nav={crew||role==='attendee'?'yes':undefined}>
 {(crew||role==='attendee')&&<WorkspaceNavigation key={role} active={tab} participant={!crew} change={B} items={crew?tabs.map(label=>({label,count:label==='Crew'?pending.length:undefined})):[...(ev&&data.user&&!joiningCrew?[{href:'#entry-pass',label:data.registered?'Entry pass':'Get pass'}]:[]),{href:'#participant-live-schedule',label:'Schedule'}]}/>}
 <div className="workspace-content">
 {demo&&<div className="demo-workspace-switch"><span>Demo workspace</span>{demo&&token&&<select aria-label="Demo role" className="compact demo-role-picker" value={token} onChange={e=>{const next=e.target.value;const requested=({demo0:'organiser',demo1:'lead',demo4:'attendee',demo7:'coordinator'} as Record<string,string>)[next]||'';sessionStorage.role=next;sessionStorage.loginRole=requested;setIntent(requested);T(next);D({});M({});L('All');B('Dashboard');open()}}>{demoRoles.map(([id,x])=><option key={id} value={id}>{x}</option>)}</select>}</div>}
 {listIssue&&<section className="signin-strip request-recovery"><p role="alert">{listIssue}</p><button type="button" className="soft" onClick={()=>retryList(v=>v+1)}>Retry event list</button></section>}
 {stateIssue&&(!listIssue||ready)&&<section className="signin-strip request-recovery"><p role="alert">{stateIssue}</p><button type="button" className="soft" onClick={()=>void reloadState().catch(()=>{})}>Retry event data</button></section>}
 {((!ready&&!listIssue)||(waitingForEventRole&&!stateIssue)||(!role&&!listIssue&&!stateIssue)||(role&&intent&&role!==intent))&&<section className="signin-strip session-state" role="status"><div>{(!ready||(waitingForEventRole&&!error))?<p>Loading your workspace.</p>:!role?<p>{data.member?.status==='pending'?'Waiting for organizer approval.':crewInviteFlow?(ev?'Request to join this event below.':'This event invitation is unavailable. Ask the organizer for a new link.'):'Open an event invitation or create an event to begin.'}</p>:null}{role&&intent&&role!==intent&&<small>You selected {roleName(intent)}. Your access for this event stays {roleName(role)}.</small>}</div></section>}
 {ready&&me.email&&<small className="muted">Signed in as {me.email}. Use this same verified email in your installed app.</small>}
 {ready&&<div className="row picker"><select aria-label="Choose event" value={event} onChange={e=>choose(e.target.value)}>{!events.length&&<option>Your events</option>}{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>{canCreateEvent&&<button onClick={()=>open('Create event')}><Plus/>New event</button>}<button type="button" className="soft" onClick={()=>void refreshMyEvents().catch(()=>retryList(v=>v+1))}>Refresh my events</button><button type="button" className="soft" onClick={()=>open('Open invitation')}>Open invitation</button></div>}
 {ev&&<section data-pass-ready={role==="attendee"&&data.registered?"yes":undefined} className={ev.experience?.theme?'hero branded-event':'hero'} style={ev.experience?.theme?({'--brand-primary':ev.experience.theme.primary,'--brand-bg':ev.experience.theme.background,'--brand-accent':ev.experience.theme.accent} as CSSProperties):undefined}><div className="art" aria-hidden="true"/><div className="relative">{ev.experience?.logo&&<img className="event-brand-logo" src={ev.experience.logo} width="64" height="64" alt=""/>}<small>{roleName(role)||'Event'} · {new Date(ev.date).toLocaleDateString('en-IN',{weekday:'long'})}</small><h1>{ev.name}</h1><div className="actions"><span><CalendarDays/>{new Date(ev.date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</span><span><MapPin/>{ev.venue}</span></div></div>
 {role==='attendee'&&!joiningCrew&&data.user&&<a className="hero-pass-link" href="#entry-pass"><Ticket aria-hidden="true"/>{data.registered?'My entry pass':'Get your pass'}<ArrowRight aria-hidden="true"/></a>}
 {crew&&<div className="progress"><div className="row"><b>{doneCount} / {totalCount} tasks done</b><span>{members.length} {org?'event':'visible'} crew</span></div><progress aria-label="Event task completion" max={totalCount||1} value={doneCount}/></div>}</section>}
 {!ev&&ready&&!event&&<section className="panel narrow"><h2>{intent?(roleName(intent)+' dashboard'):'Your events'}</h2><p>{!intent||intent==='organiser'?'Create an event or open an invitation link.':'Open the event invitation to access your workspace.'}</p>{(!intent||intent==='organiser')&&<button className="primary" onClick={()=>open('Create event')}>Create event</button>}</section>}
 {ev&&role==='attendee'&&<section className="dashboard participant-dashboard" aria-label="Participant workspace"><DashTop label="Event guide" title="Participant dashboard" description="Check session times and find your venue."/><div className="participant-layout" data-has-pass={data.registered?"yes":undefined}>{data.registered&&<div id="entry-pass" className="participant-pass" tabIndex={-1}><Pass api={api} key={event+token}/></div>}<div className="participant-program"><EventUpdates items={data.updates||[]}/><Timeline slots={data.schedule||[]}/>{data.registered&&<WorkshopBookings slots={data.schedule||[]} bookings={data.bookings||[]} change={(slot,op)=>save('workshop_change',{slot,op})} busy={busy}/>}</div></div></section>}
 {ev&&data.user&&!crew&&(data.registered?null:data.member?.status==='pending'?<section className="panel narrow"><b>Waiting for organizer approval</b><p>{roleName(data.member.role)} · {data.member.team}</p></section>:<section id={joiningCrew?undefined:'entry-pass'} className={joiningCrew?"panel narrow":"panel narrow capture-shell"}><h2>{joiningCrew?'Join the crew':'Get your pass'}</h2>
 {joiningCrew?(crewInviteToken?<Form submit={v=>save('join',{...v,requestedRole:requestedCrewRole,crewInvite:crewInviteToken})}>{profile}<label>Crew invitation<input readOnly required value="Invitation link attached"/></label><label>Team to join<select name="team" required defaultValue=""><option value="">Choose a team</option>{teamOpts}</select></label><small>Requesting to join as {requestedCrewRole==='lead'?'a lead':'a coordinator'}. The organizer approves your request.</small><button className="primary">Request to join</button></Form>:<><p role="status">A valid invitation link is required to join the crew. Ask the organizer for a fresh link, then open it here.</p>{inviteEntry}</>):<>{!demo&&<small>Attendee passes require email-code login, even if you use Google for crew access.</small>}{data.registrationBlock?<p role="status">{data.registrationBlock}</p>:data.inviteRequired&&!guestPath?<p role="status">Registration is invite-only. Ask the organizer for a guest invitation link.</p>:<>{guestPath&&<GuestInviteNotice key={event+guestInvite+token} api={api} invite={guestInvite} onValidity={setGuestValid}/>}<Selfie key={event+token} name={me.full_name} save={guestPath?async(action,body)=>{if(!guestValid)return;await work(async()=>{await api(action,{...body,invite:guestInvite});forgetGuestInvite(event);await reloadState();await refreshMyEvents().catch(()=>{});open()})}:save} busy={busy||(guestPath&&!guestValid)} days={guestPath?[]:festivalDays(ev.date,ev.experience?.endDate)}/>{guestPath&&ev.experience?.endDate&&<small>This invite covers all event days.</small>}</>}</>}
 {!guestPath&&!participantInviteFlow&&!crewInviteFlow&&!joiningCrew&&<button onClick={()=>open('Open invitation')}>Have a crew invitation?</button>}</section>)}
 {crew&&tab==='Dashboard'&&<EventUpdates items={data.updates||[]}/>}
 {crew&&<>
     {tab==='Dashboard'&&(org?<section className="dashboard organizer-dashboard" aria-label="Organizer workspace">
 <DashTop label="Organizer" title="Organizer dashboard" description="" action={<div className="actions"><button className="primary" onClick={()=>open('Organizer task desk')}><Plus/>Assign tasks</button><button onClick={()=>document.getElementById('organizer-live-schedule')?.focus()}><CalendarDays/>Edit live schedule</button><a className="ops-tools-jump" href="#organizer-tools">Tools</a></div>}/>
 <Metrics items={[[`Tasks · ${doneCount} complete`,totalCount],['Team leads',leads.length],['Awaiting approval',pending.length],['Checked in',data.entry?.admitted??0]]}/>
 <div className="ops-layout"><div className="ops-main"><section className="ops-attention" aria-labelledby="ops-attention-title"><div><h3 id="ops-attention-title">Needs attention</h3><p>{pending.length||late.length?"Review requests and follow up on tasks.":tasksRemaining?"No requests or follow-ups in the loaded tasks.":"No requests to review. Nothing to follow up on."}</p></div><div className="actions">{pending.length>0&&<button onClick={()=>B('Crew')}><Users/>{pending.length} crew {pending.length===1?'request':'requests'}<ArrowRight/></button>}{late.length>0&&<button onClick={()=>B('Assistant')}><Clock3/>{late.length} blocked or overdue<ArrowRight/></button>}</div></section><Timeline slots={data.schedule||[]} add={()=>{setSlot(null);open('Edit schedule')}} edit={s=>{setSlot(s);open('Edit schedule')}}/></div><aside className="dash-panel organizer-tools" aria-labelledby="organizer-tools"><h3 id="organizer-tools" tabIndex={-1}>Event tools</h3><div className="tool-group"><h4>Team</h4><Destinations items={[
 {title:'Task board',detail:'See tasks and deadlines',icon:NavigationIcons.Board,go:()=>B('Board')},
 {title:'Crew and approvals',detail:'See who joined and approve requests',icon:Users,go:()=>B('Crew')},
 {title:'Team progress',detail:'See how much work each team has finished',icon:ChartNoAxesColumnIncreasing,go:()=>B('Progress')},
 {title:'Follow-ups',detail:'Review overdue and blocked tasks',icon:Clock3,go:()=>B('Assistant')},
 {title:'AI planner',detail:'Turn an event brief into draft tasks',icon:Sparkles,go:()=>open('AI planner')},
 ]}/></div><div className="tool-group"><h4>Event day</h4><Destinations items={[
 {title:'Workshop capacity',detail:'Set the number of seats for a workshop',icon:CalendarDays,go:()=>open('Workshop capacity')},
 {title:'Publish an update',detail:'Post a notice for attendees or a crew team',icon:Bell,go:()=>open('Publish an update')},
 {title:'Entry overview',detail:'See how many guests have checked in',icon:ScanLine,go:()=>open('Entry overview')},
 {title:'Set event time',detail:'Set the time printed on entry passes',icon:Clock3,go:()=>open('Set event time')},
 ]}/></div><div className="tool-group"><h4>Event setup</h4><Destinations items={[
 {title:'Registration access',detail:'Choose which emails or invites can register',icon:Ticket,go:()=>open('Registration access')},
 {title:'Event appearance',detail:'Logo, colors and public page',icon:Sparkles,go:()=>open('Event appearance')},
 {title:'Invitations',detail:'Share crew and attendee links',icon:Users,go:()=>open('Invite people')},
 ...(ev?.owner?[{title:'Co-organizers',detail:'Invite a co-organizer or manage access',icon:Users,go:()=>open('Co-organizers')}]:[]),
 {title:'Special guest invites',detail:'Create a guest link with a limit on uses',icon:Ticket,go:()=>open('Special guest invites')},
 {title:'Clone event template',detail:'Reuse the theme, teams and schedule',icon:Copy,go:()=>open('Clone event template')},
 ]}/></div></aside></div>
 </section>:role==='lead'?<section className="dashboard lead-dashboard" aria-label="Lead workspace">
 <DashTop label="Team lead" title="Lead dashboard" description="" action={<button className="primary" onClick={()=>open('New task')}><Plus/>Assign a task</button>}/>
 <div className="dash-split"><div className="dash-panel"><h3>Blocked or overdue tasks</h3><FocusQueue tasks={late.map(({id,title,team,status})=>({id,title,team,status}))} open={openTask} empty={tasksRemaining?'No follow-ups in the loaded tasks.':'Nothing to follow up on.'}/></div>
 <div className="dash-panel"><h3>Team tools</h3><Destinations items={[
 {title:'Team task board',detail:'Check owners and deadlines',icon:NavigationIcons.Board,go:()=>B('Board')},
 {title:'Follow-ups',detail:'Review a draft reminder before sending',icon:Clock3,go:()=>B('Assistant')},
 {title:'Manual check-in',detail:'Find a guest and record their arrival',icon:ScanLine,go:()=>B('Gate')},
 ]}/></div></div>
 <Metrics items={[[ 'Assigned to me',myCount],['Event tasks completed',doneCount]]}/>
 <TeamProgress key={event+':lead:'+token} api={api} organizer={false}/><section className="dash-panel" aria-label="Event progress summary"><h3>Event-wide progress</h3><p>Read-only totals. Other teams' task details and contact information are private.</p>{(data.eventProgress||[]).map((t:R)=><div key={t.team} className="row"><b>{t.team}</b><small>{t.done} / {t.total} done · {t.stuck} blocked</small></div>)}</section>
 </section>:role==='gate'?<section className="dashboard gate-dashboard" aria-label="Gate workspace"><DashTop label="Check-in" title="Gate staff dashboard" description="Scan a pass, then match the photo to the guest." action={<button className="primary" onClick={()=>B('Gate')}><ScanLine/>Open scanner</button>}/></section>:
 <section className="dashboard coordinator-dashboard" aria-label={role==='coordinator'?'Coordinator workspace':'Crew workspace'}>
 <DashTop label={role==='coordinator'?'Your team':'Crew workspace'} title={`${roleName(role)||'Crew'} dashboard`} description=""/>
 <div className="dash-split"><div className="dash-panel"><h3>My tasks</h3><FocusQueue tasks={myTasks.filter(t=>t.status!=='done').map(({id,title,team,status})=>({id,title,team,status}))} open={openTask} empty={tasksRemaining?'No open assignments in the loaded tasks.':'You have no open tasks.'}/><button className="primary" onClick={()=>{L('Mine');B('Board')}}>See all my tasks<ArrowRight/></button></div>
 <div className="dash-panel coord-banner"><h3>Event progress</h3><p>{doneCount} of {totalCount} tasks completed</p><progress aria-label="Event progress" max={totalCount||1} value={doneCount}/></div></div>
 <section className="dash-panel" aria-label="Event progress summary"><h3>Event-wide progress</h3><p>Read-only totals. Other teams' task details and contact information are private.</p>{(data.eventProgress||[]).map((t:R)=><div key={t.team} className="row"><b>{t.team}</b><small>{t.done} / {t.total} done · {t.stuck} blocked</small></div>)}</section><div className="dash-panel"><h3>Crew tools</h3><Destinations items={[
 {title:'Task board',detail:'See tasks and who owns them',icon:NavigationIcons.Board,go:()=>{L('All');B('Board')}},
 {title:'Crew directory',detail:'Find a crew member by name, team or role',icon:Users,go:()=>B('Crew')},
 ...(role==='coordinator'?[{title:'My teams',detail:'See your team or ask to join a second one',icon:Users,go:()=>B('My teams')}]:[]),
 {title:'Updates',detail:'Read new assignments and messages',icon:Bell,go:()=>open('Notifications')},
 ]}/></div>
 </section>)}
 {tab==='Board'&&<><div className="row heading"><h2>Task board</h2><div className="actions">{!demo&&<button type="button" onClick={()=>openTeamHelp()}>Team help</button>}{org&&<button className="soft" onClick={()=>open('AI planner')}><Sparkles/>AI planner</button>}{manager&&<button className="primary" onClick={()=>open('New task')}><Plus/>New task</button>}</div></div>
 <div className="actions filters">{['All','Mine',...new Set([...(data.member?.team?[data.member.team]:[]),...tasks.map(t=>t.team)])].map(x=><button className={filter===x?'on':''} key={x} onClick={()=>L(x)}>{x}</button>)}</div>
 <div className="board">{statuses.map(s=>{const list=tasks.filter(t=>t.status===s&&(filter==='All'||(filter==='Mine'?t.assignee===data.user:t.team===filter)));return <section key={s} className={'lane '+s}><h3><u/>{s}<em>{list.length}</em></h3>{list.map(card)}{!list.length&&<p className="empty">No tasks here</p>}</section>})}</div>{tasksRemaining&&<p>Showing {tasks.length} of {data.visibleTaskCount??totalCount} visible tasks. Board filters apply to loaded tasks.</p>}{pageControl('tasks')}</>}
 {tab==='Crew'&&<><div className="row heading crew-directory-heading"><h2>Team directory</h2>{org&&<button type="button" className="primary crew-invite-button" onClick={()=>open('Invite people')}><Plus aria-hidden="true"/>Invite</button>}</div>
 {pending.map(m=><section className="panel" key={m.id}><b>{m.name} · awaiting approval</b>{m.designation&&<p>{m.designation}</p>}<Form submit={v=>save('approve',{...v,id:m.id})}><label>Approved role<select name="role" defaultValue={m.role}><option value="coordinator">Coordinator</option><option value="lead">Lead</option><option value="gate">Gate staff</option></select></label><label>Approved team<select name="team" defaultValue={teamChoices.includes(m.team)?m.team:'Core'} required>{teamOpts}</select></label><label>Designation<input name="designation" defaultValue={m.designation} required/></label><button className="primary">Approve member</button></Form></section>)}
 <input type="search" placeholder="Search by name, team or role" value={search} onChange={e=>U(e.target.value)}/><div className="grid gap-4 md:grid-cols-3 mt-4">{members.filter(m=>[m.name,m.designation,m.team,m.role].join(' ').toLowerCase().includes(search.toLowerCase())).map(m=><section className="panel" key={m.id}><b><i>{initials(m.name)}</i>{m.name}</b><p>{m.designation} · {m.team}</p><a href={'tel:'+m.phone}><Phone/>{m.phone}</a></section>)}</div></>}
 {tab==='Assistant'&&<div className="grid gap-5 md:grid-cols-2 mt-6"><section className="panel"><h2>Ask about the event</h2><Form submit={v=>runAi('ask',v,Q)}><label htmlFor="crewpass-question">Your question</label><input id="crewpass-question" name="text" required maxLength={2000} placeholder="Who is handling the stage?"/><button className="primary" disabled={ai.busy} aria-busy={ai.busy}><Send/>Ask</button></Form>{askFailure&&<div className="request-recovery"><p role="alert">{askFailure.message}</p><button type="button" className="soft" disabled={ai.busy} onClick={()=>void runAi('ask',{text:askFailure.text},Q)}>Retry question</button></div>}{answer.answer&&<p>{answer.sample?'Demo example · ':''}{answer.answer}</p>}{person(answer.contact)&&<a href={'tel:'+person(answer.contact)?.phone}><Phone/>Call {person(answer.contact)?.name}</a>}</section>
 {manager&&<section className="panel"><h2>Follow up</h2><p>{late.length} blocked or overdue{tasksRemaining?' in the loaded tasks':''}</p>{late.filter(t=>org||sameCurrentTeam(t.team)).map(t=><button className="row w-full" key={t.id} disabled={ai.busy} onClick={()=>{if(ai.active())return;S(t.id);open('Review nudge');void runAi('nudge',{id:t.id},Q)}}>{t.title}<ArrowRight/></button>)}</section>}</div>}
 {tab==='Progress'&&manager&&<><TeamProgress key={event+':progress:'+teamsRevision+':'+token} organizer={org} openAdd={()=>open('Add team')} api={api}/>{org&&<SecondaryTeams key={event+':approvals:'+teamsRevision+':'+token} organizer api={api}/>}</>}
 {tab==='My teams'&&role==='coordinator'&&<SecondaryTeams key={event+':my-teams:'+token} organizer={false} api={api}/>}
 {tab==='Team reviews'&&role==='coordinator'&&<TeamProgress key={event+':reviews:'+token} reviewsOnly organizer={false} api={api}/>}
 {tab==='Billing'&&canViewBilling&&<Billing key={event+':'+token} eventName={ev?.name||''} team={data.member?.team||''} organizer={org} api={api}/>}
 {(role==='gate'||role==='lead')&&<div hidden={tab!=='Gate'}><Gate api={api} lead={role==='lead'} active={tab==='Gate'} key={JSON.stringify([event,role,token,data.user])}/></div>}</>}
 </div></div>}
 </main>
 {modal&&<div className="overlay"><section id="workspace-dialog" className={modal==='Create event'||modal==='Event appearance'?'panel dialog theme-editor-dialog':'panel dialog'} role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="row"><h2 id="dialog-title" tabIndex={-1}>{modal}</h2><button onClick={()=>open()} title="Close" aria-label="Close"><X/></button></div>
 {modal==='Profile'&&<Form submit={v=>work(async()=>{const x=await api('profile',{...v,...(avatarDraft!==null?{avatar:avatarDraft}:{})});M(x.me);open();setSaved('Profile saved.')})}><AvatarField photo={me.avatar_url} name={me.full_name} pending={avatarDraft} onPhoto={setAvatarDraft} onBusy={setAvatarBusy}/><p>{me.email||'Verified account'} · {roleName(role)||'No approved event role'}</p><label>Full name and surname<input name="name" defaultValue={me.full_name} autoComplete="name" required/></label><label>Phone (optional)<input name="phone" type="tel" defaultValue={me.phone} autoComplete="tel"/></label><button className="primary" disabled={busy||avatarBusy}>Save profile</button></Form>}
 {modal==='Settings'&&<div className="settings-actions"><b>Appearance</b><button onClick={()=>{localStorage.theme=dark?'light':'dark';K(!dark)}}>{dark?'Use light theme':'Use dark theme'}</button><b>Install on your device</b><button onClick={()=>install?install.prompt():open('Install CrewPass')}>Install options</button>{!demo&&<PhoneNotificationSettings key={token} api={api}/>}</div>}
 {modal==='Organizer task desk'&&org&&<div className="settings-actions"><p>Choose a team lead or another crew member to own the task.</p><button className="primary" disabled={!leads.length} onClick={()=>open('Assign to a lead')}>Assign to a lead</button>{!leads.length&&<small>No team leads yet. Approve a lead in Crew.</small>}<button onClick={()=>open('New task')}>Assign to any crew member</button><button onClick={()=>{open();B('Board')}}>View all tasks</button></div>}
 {modal==='Entry overview'&&org&&<><p><b>{data.entry?.admitted??0}</b> checked in of <b>{data.entry?.registered??0}</b> registered.</p><p>Gate staff scan passes. Leads can check guests in manually.</p></>}
 {modal==='Workshop capacity'&&org&&<Form submit={v=>save('workshop_change',{...v,op:'capacity'})}><label>Session<select required name="slot" defaultValue=""><option value="">Choose a published session</option>{(data.schedule||[]).map((s:R)=><option key={s.id} value={s.id}>{s.title}{s.capacity?' ('+s.capacity+' places)':''}</option>)}</select></label><label>Number of places<input name="seats" type="number" min="1" max="7000" required/></label><button className="primary" disabled={busy}>Save workshop capacity</button></Form>}
 {modal==='Edit schedule'&&org&&<Form submit={v=>work(async()=>{await api('schedule_save',{...v,id:slot?.id,starts_at:v.starts_at+'+05:30',ends_at:v.ends_at+'+05:30'});await reloadState();open();setSaved(slot?'Schedule changes published.':'Schedule item published.')})}><p>{slot?'Update this session in the participant timeline.':'Add a session to the participant timeline.'} All times are in IST.</p><label>Session title<input name="title" required defaultValue={slot?.title}/></label><label>Team<input name="team" required defaultValue={slot?.team}/></label><label>Location<input name="venue" required defaultValue={slot?.venue}/></label><label>Starts at (IST)<input type="datetime-local" name="starts_at" required defaultValue={slot?scheduleTime(slot.starts_at):''}/></label><label>Ends at (IST)<input type="datetime-local" name="ends_at" required defaultValue={slot?scheduleTime(slot.ends_at):''}/></label><button className="primary" disabled={busy}>{slot?'Publish changes':'Publish schedule item'}</button></Form>}
 {modal==='Install CrewPass'&&<p>On iPhone, open in Safari and tap Share → Add to Home Screen. On Android, open Chrome’s menu and choose Install app or Add to Home screen.</p>}
 {modal==='Add team'&&org&&<Form submit={v=>work(async()=>{await api('team_add',v);E((await api('list')).events);refreshTeams(n=>n+1);open();setSaved('Team added.')})}><label>Team name<input name="team" required maxLength={60} placeholder="e.g. Design"/></label><button className="primary" disabled={busy}>Add team</button></Form>}
 {modal==='Set event time'&&org&&<Form submit={v=>work(async()=>{await api('event_time_save',v);E((await api('list')).events);open();setSaved('Event time updated.')})}><label>Event start time (IST)<input type="time" name="startTime" required defaultValue={ev?.start_time?.slice(0,5)||''}/></label><button className="primary" disabled={busy}>Save event time</button></Form>}
 {modal==='Publish an update'&&org&&<UpdateComposer api={api} teams={teamChoices} slots={(data.schedule||[]).filter((s:R)=>s.capacity)} done={()=>{open();setSaved('Event update published.');void reloadState().catch(()=>{})}}/>}
 {modal==='Clone event template'&&org&&<Form submit={v=>save('clone_event',v)}><p>Copies the theme, teams, and schedule. The new event starts private and free; no attendees, accounts, passes, tasks or payment records are copied.</p><label>New event name<input name="title" required maxLength={120} defaultValue={ev?.name+' (copy)'}/></label><label>New start date<input type="date" name="date" required/></label><button className="primary" disabled={busy}>Clone event template</button></Form>}
 {modal==='Open invitation'&&inviteEntry}
 {modal==='Co-organizers'&&org&&ev?.owner&&<OrganizerInvites key={event+token} api={api} event={event} eventName={ev?.name}/>}
 {modal==='Special guest invites'&&org&&<SpecialInvites key={event} api={api} event={event} eventName={ev?.name}/>}
 {modal==='Event appearance'&&org&&ev&&<Form submit={v=>work(async()=>{await api('event_appearance_save',v);E((await api('list')).events);open();setSaved('Event appearance saved.')})}><EventExperienceFields key={token+':'+event+':'+role} api={api} initial={ev.experience} appearanceOnly/><button className="primary" disabled={busy}>Save event appearance</button></Form>}
 {modal==='Registration access'&&org&&ev&&<Form submit={v=>work(async()=>{await api('registration_access_save',v);E((await api('list')).events);await reloadState();open();setSaved('Registration access updated.')})}><RegistrationAccessFields key={event} initial={{accessMode:currentAccess,domains:ev.allowed_email_domains}}/><p>Changing this applies to new registrations. Existing passes still work.</p><button className="primary" disabled={busy}>Save registration access</button></Form>}
 {modal==='Create event'&&<Form submit={v=>createEventAttempt.start(v,sendCreateEvent,acceptCreatedEvent)}><fieldset disabled={busy||createEventAttempt.phase!=='idle'} style={{border:0,padding:0,margin:0,minWidth:0}}><label>Full name<input name="name" defaultValue={me.full_name} required maxLength={120} autoComplete="name"/></label><EventPhone initial={me.phone}/><label>Event name<input required maxLength={120} name="title"/></label><label>Event date<input required type="date" name="date"/></label><label>Event start time (IST)<input required type="time" name="startTime"/></label><label>Venue<input required maxLength={120} name="venue"/></label><label>Event teams (optional, comma-separated)<input name="teamNames" maxLength={1800} placeholder="Design, Stage, Hospitality"/></label><RegistrationAccessFields/><EventExperienceFields key={token+':'+event+':'+role} api={api} creating/><button className="primary" disabled={busy||createEventAttempt.phase!=='idle'} aria-busy={createEventAttempt.phase==='sending'}>{createEventAttempt.phase==='sending'?'Creating event…':'Create event'}</button></fieldset>{createEventAttempt.error&&<p role="alert">{createEventAttempt.error}</p>}{createEventAttempt.phase==='recheck'&&<div className="request-recovery"><p role="status">Event creation could not be confirmed. Retry the same request to check its result.</p><button type="button" className="soft" onClick={()=>createEventAttempt.retry(sendCreateEvent,acceptCreatedEvent)}>Recheck event creation</button></div>}</Form>}
 {modal==='Invite people'&&org&&<div className="invite-link-actions">{ev?.owner&&<button type="button" className="soft" onClick={()=>open('Co-organizers')}><Users aria-hidden="true"/>Invite co-organizer</button>}{ev?.experience?.published&&<><a href={'/events/'+encodeURIComponent(event)}>View public event page</a><button onClick={()=>work(async()=>{await navigator.clipboard.writeText(location.origin+'/events/'+encodeURIComponent(event));Q({copied:'public'})})}><Copy/>{answer.copied==='public'?'Copied':'Copy public event link'}</button></>}
 {currentAccess==='invite'&&<button onClick={()=>open('Special guest invites')}>Create an attendee invite</button>}
 <InviteLinks key={event+token} event={event} eventName={ev?.name} inviteOnly={currentAccess==='invite'} api={api}/></div>}
 {modal==='Team help'&&crew&&!demo&&<TeamHelp key={token+':'+event+':'+helpTarget} api={api} target={helpTarget||undefined}/>}
 {modal==='Notifications'&&<>{!demo&&<button type="button" onClick={()=>openTeamHelp()}>Team help requests</button>}{!notes.length?<p>{pages.next('messages')?'No updates in the loaded list.':'No notifications yet.'}</p>:notes.map((n,i)=><button key={i} onClick={()=>{S(n.task);open('Task details')}}>{n.body}</button>)}{pageControl('messages')}</>}
 {modal==='Task details'&&active&&<><h3>{active.title}</h3>{!demo&&active.status==='stuck'&&<button type="button" onClick={()=>openTeamHelp(active.id)}>View help request</button>}<p>{active.description}</p><p>{active.team} · {when(active.due_at)} · {active.status}</p>
 {managerCanEditActive?<Form submit={v=>save('owner',{...v,id:selected})}><select required name="assignee" defaultValue={active.assignee||''}>{peopleOptions}</select><button className="soft">Assign owner</button></Form>:<p>{person(active.assignee)?.name}</p>}
 {(managerCanEditActive||active.assignee===data.user)&&<div className="actions">{statuses.slice(1).map(x=><button key={x} className="soft" onClick={()=>save('status',{id:selected,status:x})}>{x==='accepted'?'Accept':x==='done'?'Mark done':'Stuck'}</button>)}</div>}
 <h3>Discussion</h3>{messages.filter(m=>m.task===selected).map(m=><p key={m.id}>{person(m.author)?.name} · {m.body}</p>)}{pageControl('messages')}{commentForm('Task details')}</>}
 {modal==='Review nudge'&&answer.answer&&<><p>{answer.sample?'Demo · ':''}Suggested helper · {person(answer.contact)?.name||'None available'}</p>{commentForm('Review nudge',answer.answer)}</>}
 {modal==='AI planner'&&!draft.length&&<Form submit={v=>runAi('plan',v,review)}><textarea name="text" required maxLength={2000} placeholder="Describe your event, audience, timing and teams…"/><button className="primary" disabled={ai.busy} aria-busy={ai.busy}><Sparkles/>Draft plan</button></Form>}
 {modal==='Assign to a lead'&&org&&!draft.length&&<button className="primary" onClick={()=>A([{}])}>Write a task for a lead<ArrowRight/></button>}
 {modal==='New task'&&!draft.length&&<><button className="soft" disabled={ai.busy&&voicePhase!=='recording'} aria-busy={voicePhase==='opening'||voicePhase==='drafting'} onClick={()=>void record()}>{voicePhase==='recording'?<AudioLines/>:<Mic/>}{voicePhase==='recording'?'Stop and draft tasks':voicePhase==='opening'?'Opening microphone…':voicePhase==='drafting'?'Drafting tasks…':'Record voice note'}</button><button disabled={ai.busy} onClick={()=>A([role==='lead'?{team:data.member?.team}:{}])}>Write a task<ArrowRight/></button></>}
 {!!draft.length&&<Form submit={()=>save('assign',{tasks:draft.map(t=>({...t,due_at:new Date(t.due_at).toISOString()})),plan:modal==='AI planner',leadOnly:modal==='Assign to a lead'})}>{answer.sample&&<p>This is a sample draft. Gemini is not connected.</p>}{draft.map((t,i)=>{
 const set=(key:string,value:string)=>A(draft.map((x,j)=>i===j?{...x,[key]:value}:x))
 return <fieldset key={i}><div className="row"><b>Task {i+1}</b><button type="button" onClick={()=>A(draft.filter((_,j)=>i!==j))}>Remove</button></div>
 {['title','team','description','due_at'].map(k=><label key={k}>{k==='due_at'?'Deadline':k}<input type={k==='due_at'?'datetime-local':'text'} required={k!=='description'} readOnly={k==='team'&&role==='lead'} value={t[k]||''} onChange={e=>set(k,e.target.value)}/></label>)}
 <label>{t.owner&&!t.assignee?'Confirm owner · '+t.owner:'Owner'}<select value={t.assignee||''} required={modal!=='AI planner'} onChange={e=>set('assignee',e.target.value)}>{peopleOptions}</select></label></fieldset>})}<button className="primary" disabled={busy}><Check/>Approve and save</button></Form>}
 </section></div>}
 </div>
}
