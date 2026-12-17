'use client'
import {useEffect,useState,useRef} from 'react'
import {createClient} from '@supabase/supabase-js'
import {Ticket,LayoutGrid,Users,ScanLine,Sparkles,Plus,Phone,ArrowRight,CalendarDays,MapPin,Sun,Moon,Mic,Bell,Download,X,Copy,Clock3,MessageCircle,LogOut,Check,Send,AudioLines} from 'lucide-react'
import {Gate,Pass,Selfie} from './entry'
import {oauthReturnTo} from '../lib/auth.mjs'
import {loginRoles,roleName,roleIntent,Timeline,type Slot} from './role-ui'
type R=Record<string,any>
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
const client=url?createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{flowType:'pkce'}}):null
const demo=!client&&process.env.NODE_ENV==='development'
const statuses=['assigned','accepted','stuck','done']
const labels=['Organiser','Lead','Volunteer','Gate staff','Attendee','Designer','Pending member','Coordinator']
const local=(date:string)=>{const d=new Date(date);return isNaN(+d)?'':new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const when=(s:string)=>new Date(s).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})
const initials=(s:string)=>s.split(' ').map(x=>x[0]).slice(0,2).join('')
function Form({submit,children}:{submit:(v:any)=>any,children:React.ReactNode}){
 return <form onSubmit={e=>{e.preventDefault();submit(Object.fromEntries(new FormData(e.currentTarget)))}}>{children}</form>
}
export default function Home(){
 const [token,T]=useState(''),[events,E]=useState<R[]>([]),[event,V]=useState(''),[data,D]=useState<R>({}),[me,M]=useState<R>({})
 const [tab,B]=useState('Dashboard'),[modal,O]=useState(''),[error,F]=useState(''),[busy,W]=useState(false),[email,H]=useState(''),[ready,Y]=useState(false)
 const [authMode,setAuthMode]=useState<'login'|'signup'|null>(null),[authReady,setAuthReady]=useState(false)
 const [intent,setIntent]=useState(''),[demoLogin,setDemoLogin]=useState(false),[saved,setSaved]=useState(''),[slot,setSlot]=useState<Slot|null>(null)
 const [draft,A]=useState<R[]>([]),[answer,Q]=useState<R>({}),[selected,S]=useState(''),[filter,L]=useState('All'),[install,I]=useState<any>(),[dark,K]=useState(false),[link,J]=useState(''),[recording,G]=useState(false),[search,U]=useState('')
 const recorder=useRef<MediaRecorder|null>(null)
 const ev=events.find(e=>e.id===event),role=data.member?.status==='approved'?data.member.role:'',manager=['lead','organiser'].includes(role),org=role==='organiser'
 const tasks:R[]=data.tasks||[],people:R[]=data.directory||[],members=people.filter(m=>m.status==='approved'),pending=people.filter(m=>m.status==='pending'),messages:R[]=data.messages||[]
 const person=(id:string)=>members.find(p=>p.user===id)
 const active=tasks.find(t=>t.id===selected),late=tasks.filter(t=>t.status==='stuck'||t.status!=='done'&&Date.parse(t.due_at)<Date.now())
 const notes=[...tasks.filter(t=>t.assignee===data.user&&t.status==='assigned').map(t=>({task:t.id,body:'Assigned to you · '+t.title})),...messages.filter(m=>m.author!==data.user&&(manager||tasks.some(t=>t.id===m.task&&t.assignee===data.user))).reverse()]
 async function api(action:string,body:R={}){
  const r=await fetch('/api',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,event,...body})})
  const x=await r.json();if(!r.ok)throw Error(x.error);return x
 }
 async function work(fn:()=>Promise<any>){F('');W(true);try{await fn()}catch(e){F(e instanceof Error?e.message:'Please try again')}finally{W(false)}}
 function open(name=''){O(name);F('');Q({});A([]);if(recorder.current?.state==='recording'){recorder.current.onstop=null;recorder.current.stop();recorder.current.stream.getTracks().forEach(t=>t.stop());G(false)}}
 function choose(id:string){V(id);B('Dashboard');D({});L('All');open();history.replaceState(null,'',id?'/?event='+id:'/')}
 useEffect(()=>{
  const p=new URLSearchParams(location.search);V(p.get('event')||'');J(p.get('join')||'')
  K(localStorage.theme==='dark')
  setIntent(roleIntent(sessionStorage.loginRole)||(p.get('join')==='attendee'?'attendee':''))
  if(demo)T(sessionStorage.role||'')
  if(!client)setAuthReady(true)
  const sub=client?.auth.onAuthStateChange((_,s)=>{T(s?.access_token||'');setAuthReady(true);if(!s){D({});M({});E([]);H('');Y(false);setAuthMode(null)}})
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{})
  const offer=(e:Event)=>{e.preventDefault();I(e)};window.addEventListener('beforeinstallprompt',offer)
  return ()=>{sub?.data.subscription.unsubscribe();window.removeEventListener('beforeinstallprompt',offer)}
 },[])
 useEffect(()=>{
  if(!token)return
  let live=true
  work(async()=>{const x=await api('list');if(!live)return;E(x.events);M(x.me||{});Y(true);if(!event&&x.events.length){const preferred=x.events.find((e:R)=>x.memberships?.some((m:R)=>m.event===e.id&&m.status==='approved'&&m.role===intent));V((preferred||x.events[0]).id)}})
  return ()=>{live=false}
 },[token,event])
 useEffect(()=>{
  if(!event||!token)return
  let live=true,seq=0
  const load=async()=>{const n=++seq;try{const x=await api('state');if(live&&n===seq)D(x)}catch(e){if(live)F((e as Error).message)}}
  load()
  const timer=setInterval(load,demo?3000:10000)
  const channel=client?.channel('event-'+event)
  for(const table of ['tasks','messages','memberships'])channel?.on('postgres_changes',{event:'*',schema:'public',table,filter:'event=eq.'+event},load)
  channel?.subscribe()
  return ()=>{live=false;clearInterval(timer);if(channel)client?.removeChannel(channel)}
 },[event,token])
 const save=(action:string,v:R={})=>work(async()=>{const x=await api(action,v);if(x.id)choose(x.id);else{D(await api('state'));open()}})
 const profile=<><label>Full name and surname<input name="name" defaultValue={me.full_name} required placeholder="Aditi Sen"/></label><label>Phone number<input type="tel" name="phone" defaultValue={me.phone} required placeholder="+91…"/></label></>
 const leads=members.filter(m=>m.role==='lead'),myTasks=tasks.filter(t=>t.assignee===data.user)
 const joiningCrew=link==='crew'||!link&&['lead','coordinator'].includes(intent)
 const peopleOptions=<><option value="">Choose owner</option>{(modal==='Assign to a lead'?leads:members).map(m=><option value={m.user} key={m.id}>{m.name} · {m.team}</option>)}</>
 function review(x:R){Q(x);A(x.tasks.map((t:R)=>({...t,due_at:local(t.due_at)})))}
 async function record(){
  if(recording){recorder.current?.stop();G(false);return}
  const stream=await navigator.mediaDevices.getUserMedia({audio:true})
  const rec=recorder.current=new MediaRecorder(stream),chunks:Blob[]=[]
  rec.ondataavailable=e=>chunks.push(e.data)
  rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());G(false);const f=new FileReader();f.onload=()=>work(async()=>review(await api('voice',{audio:String(f.result).split(',')[1],mime:rec.mimeType.split(';')[0]})));f.readAsDataURL(new Blob(chunks))}
  rec.start();G(true);setTimeout(()=>{if(rec.state==='recording')rec.stop()},45000)
 }
 const card=(t:R)=><button key={t.id} className="card" onClick={()=>{S(t.id);open('Task details')}}>
  <div className="row"><small className="tag">{t.team}</small><span className="muted"><MessageCircle size={14}/> {messages.filter(m=>m.task===t.id).length}</span></div>
  <strong>{t.title}</strong><div className="row"><span className="name"><i>{initials(person(t.assignee)?.name||'?')}</i>{person(t.assignee)?.name.split(' ')[0]||'Open'}</span><small className={late.includes(t)?'late':''}><Clock3 size={13}/>{when(t.due_at)}</small></div></button>
 const tabs=role==='gate'?['Dashboard','Gate','Crew']:['Dashboard','Board','Crew','Assistant',...(role==='lead'?['Gate']:[])]
 const crew=!!data.directory
 return <div className={dark?'app dark':'app'}>
 <header><div className="wrap row"><b className="logo"><i><Ticket/></i>CrewPass</b><div className="actions">
 {demo&&token&&<select aria-label="Demo role" className="compact" value={token} onChange={e=>{sessionStorage.role=e.target.value;T(e.target.value);D({});M({});B('Dashboard');open()}}>{labels.map((x,i)=><option key={x} value={'demo'+i}>Demo · {x}</option>)}</select>}
 <button title="Install" onClick={()=>install?install.prompt():open('Install CrewPass')}><Download/></button><button title="Theme" onClick={()=>{localStorage.theme=dark?'light':'dark';K(!dark)}}>{dark?<Sun/>:<Moon/>}</button>
 {crew&&<button title="Notifications" onClick={()=>open('Notifications')}><Bell/>{notes.length>0&&<em>{notes.length}</em>}</button>}
 {token&&<button className="account-action" onClick={()=>open('Profile')}>Profile</button>}{token&&<button className="account-action" onClick={()=>open('Settings')}>Settings</button>}
 {token&&<button title={demo?"Exit demo":"Sign out"} onClick={()=>{open();setSaved('');if(demo){setDemoLogin(false);sessionStorage.removeItem("role");T("");D({});M({});E([]);Y(false);B("Dashboard")}else if(client)work(async()=>{const {error}=await client!.auth.signOut();if(error)throw error})}}><LogOut/></button>}</div></div></header>
 {busy&&<div className="loading"/>}
 {error&&<button className="error" onClick={()=>F('')}>{error}<X/></button>}
 <main className="wrap">
 {saved&&token&&<div className="signin-strip" role="status">{saved}<button onClick={()=>setSaved('')}>Dismiss</button></div>}
  {!authReady?<section className="panel narrow" aria-live="polite">Checking your session...</section>:!token?
 <section className="panel narrow auth-welcome" aria-labelledby="auth-title">
 <div>
 <span className="auth-eyebrow">YOUR EVENT WORKSPACE</span>
 <h1 id="auth-title">{email?'Check your email':authMode==='login'?'Log in to CrewPass':authMode==='signup'?'Create your CrewPass account':'Welcome to CrewPass'}</h1>
 <p>{email?`Enter the one-time code sent to ${email}.`:authMode?'Use an email code to continue. No password needed.':'Plan tasks, coordinate your crew, and check in attendees in one place.'}</p>
 </div>
 {!email&&<fieldset className="role-choice-set"><legend>Continue as</legend><div className="role-choice-grid">{loginRoles.map(([id,label,detail])=><label className={intent===id?'chosen':''} key={id}><input type="radio" name="login-role" checked={intent===id} onChange={()=>{setIntent(id);sessionStorage.loginRole=id;F('')}}/><span><b>{label}</b><small>{detail}</small></span></label>)}</div><small>The choice guides sign-in. Only approved event memberships grant permissions.</small></fieldset>}
 {!authMode?<div className="auth-choices">
 <button className="primary" type="button" disabled={!intent} onClick={()=>{F('');setAuthMode('login')}}>Log in<ArrowRight/></button>
 <button className="soft" type="button" disabled={!intent} onClick={()=>{F('');setAuthMode('signup')}}>Sign up</button>
 </div>:<><Form submit={v=>work(async()=>{
  if(!client)return
  if(email){
   const {error}=await client.auth.verifyOtp({email,token:String(v.code).trim(),type:'email'})
   if(error)throw error
  }else{
   const address=String(v.email).trim()
   const {error}=await client.auth.signInWithOtp({email:address,options:{shouldCreateUser:authMode==='signup'}})
   if(error)throw error
   H(address)
  }
 })}>
 {email?<label>One-time code<input key="otp" name="code" required inputMode="numeric" autoComplete="one-time-code" autoFocus/></label>:<label>Email address<input key="email" type="email" required name="email" autoComplete="email" placeholder="you@college.edu" autoFocus/></label>}
 <button className="primary" disabled={busy||!client}>{email?'Verify code':'Email me a code'}<ArrowRight/></button>
 {!client&&<small>Live email sign-in is not connected here.</small>}
 </Form><button className="auth-back" type="button" disabled={busy} onClick={()=>{F('');if(email)H('');else setAuthMode(null)}}>{email?'Change email':'Back'}</button></>}
 {!email&&intent==='attendee'&&<small>Email-code sign-in is required to get a participant pass.</small>}
 {!email&&intent!=='attendee'&&<button className="soft" type="button" disabled={busy||!client||!intent} onClick={()=>work(async()=>{
  if(!client)return
  const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:oauthReturnTo(location.href)}})
  if(error)throw error
 })}>Continue with Google</button>}
 {demo&&<div className="auth-demo"><small>Fictional data only. One demo ID works for every selected role.</small>
 {!demoLogin?<button type="button" onClick={()=>{F('');setDemoLogin(true)}}>Explore demo<ArrowRight/></button>:<Form submit={v=>{
  if(!intent){F('Choose a demo role first.');return}
  if(v.id!=='demo@crewpass.test'||v.password!=='CrewPassDemo!'){F('Use the demo ID and password shown below.');return}
  const assigned=({lead:'demo1',attendee:'demo4',coordinator:'demo7',organiser:'demo0'} as Record<string,string>)[intent]
  F('');setAuthMode(null);sessionStorage.role=assigned;T(assigned)
 }}><small>Demo ID: <b>demo@crewpass.test</b> · Password: <b>CrewPassDemo!</b></small><label>Demo ID<input name="id" required autoComplete="off"/></label><label>Demo password<input name="password" type="password" required autoComplete="off"/></label><button className="primary">Enter demo</button></Form>}</div>}
 </section>:
 <><section className="signin-strip" role="status"><div><b>{demo?'Demo workspace':'Signed in successfully'}{me.full_name?' · '+me.full_name:''}</b><p>{!ready?'Loading your workspace…':role?'Event role: '+roleName(role):data.member?.status==='pending'?'Waiting for organizer approval.':'Open an event invitation or create an event to begin.'}</p>{role&&intent&&role!==intent&&<small>You selected {roleName(intent)}. Your access for this event stays {roleName(role)}.</small>}</div></section>
 {ready&&<div className="row picker"><select aria-label="Choose event" value={event} onChange={e=>choose(e.target.value)}>{!events.length&&<option>Your events</option>}{events.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>{(!intent||intent==='organiser'||org)&&<button onClick={()=>open('Create event')}><Plus/>New event</button>}</div>}
 {ev&&<section className="hero"><div className="art"/><div className="relative"><small>{roleName(role)||'Event'} · {new Date(ev.date).toLocaleDateString('en-IN',{weekday:'long'})}</small><h1>{ev.name}</h1><div className="actions"><span><CalendarDays/>{new Date(ev.date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}</span><span><MapPin/>{ev.venue}</span></div></div>
 {crew&&<div className="progress"><div className="row"><b>{tasks.filter(t=>t.status==='done').length} / {tasks.length} tasks done</b><span>{members.length} crew</span></div><progress max={tasks.length||1} value={tasks.filter(t=>t.status==='done').length}/></div>}</section>}
 {!ev&&ready&&!event&&<section className="panel narrow"><h2>{intent?(roleName(intent)+' dashboard'):'Your events'}</h2><p>{!intent||intent==='organiser'?'Create an event or open an invitation link.':'Open the event invitation to access your workspace.'}</p>{(!intent||intent==='organiser')&&<button className="primary" onClick={()=>open('Create event')}>Create event</button>}</section>}
 {ev&&role==='attendee'&&<section className="workspace-home"><h2>Participant dashboard</h2><Timeline slots={data.schedule||[]}/></section>}
 {ev&&data.user&&!crew&&(data.registered?<Pass api={api} key={event+token}/>:data.member?.status==='pending'?<section className="panel narrow">Your crew request is awaiting organiser approval.</section>:<section className="panel narrow"><h2>{joiningCrew?'Join the crew':'Get your pass'}</h2>
 {joiningCrew?<Form submit={v=>save('join',{...v,requestedRole:intent})}>{profile}<button className="primary">Request to join</button></Form>:<>{!demo&&<small>Attendee passes require email-code login, even if you use Google for crew access.</small>}<Selfie name={me.full_name} save={save} domains={ev.allowed_email_domains}/></>}
 <button onClick={()=>J(joiningCrew?'attendee':'crew')}>{joiningCrew?'Register as participant':'Join the crew'}</button></section>)}
 {crew&&<><nav>{tabs.map(x=><button key={x} className={tab===x?'active':''} onClick={()=>B(x)}>{x==='Gate'?<ScanLine/>:x==='Crew'?<Users/>:x==='Assistant'?<Sparkles/>:<LayoutGrid/>}{x}{x==='Crew'&&pending.length>0&&<em>{pending.length}</em>}</button>)}</nav>
 {tab==='Dashboard'&&<section className="panel workspace-home">
 <div className="row heading"><h2>{roleName(role)||'Crew'} dashboard</h2>{org&&<button className="primary" onClick={()=>open('Organizer task desk')}>Manage assignments</button>}</div>
 {org?<><p>Manage your leads, crew, tasks, schedule and entry from one place.</p><div className="role-metrics"><article><b>{tasks.length}</b> tasks</article><article><b>{leads.length}</b> leads</article><article><b>{pending.length}</b> pending</article><article><b>{data.entry?.admitted??0}</b> checked in</article></div><div className="workspace-links"><button onClick={()=>B('Board')}>Task board</button><button onClick={()=>B('Crew')}>Crew and approvals</button><button onClick={()=>open('Invite people')}>Invitations</button><button onClick={()=>open('AI planner')}>AI planner</button><button onClick={()=>B('Assistant')}>Follow-ups</button><button onClick={()=>open('Entry overview')}>Entry overview</button><button onClick={()=>{setSlot(null);open('Edit schedule')}}>Add schedule item</button></div>
 <Timeline slots={data.schedule||[]} edit={s=>{setSlot(s);open('Edit schedule')}}/></>
 :role==='lead'?<><p>Assign work to your crew and follow up on delayed tasks.</p><div className="role-metrics"><article><b>{myTasks.length}</b> assigned to me</article><article><b>{late.length}</b> need follow-up</article></div><div className="workspace-links"><button className="primary" onClick={()=>open('New task')}>Assign a task</button><button onClick={()=>B('Board')}>Team task board</button><button onClick={()=>B('Assistant')}>Follow-ups</button><button onClick={()=>B('Gate')}>Gate desk</button></div></>
 :role==='gate'?<><p>Scan participant passes and check the photo at the gate.</p><button className="primary" onClick={()=>B('Gate')}>Open scanner</button></>
 :<><p>{role==='coordinator'?'Coordinate your crew, check progress and share updates.':'See your assignments and keep your team up to date.'}</p><div className="role-metrics"><article><b>{myTasks.length}</b> assigned to me</article><article><b>{myTasks.filter(t=>t.status==='done').length}</b> completed</article></div><div className="workspace-links"><button className="primary" onClick={()=>{L('Mine');B('Board')}}>My assignments</button><button onClick={()=>{L('All');B('Board')}}>Team task board</button><button onClick={()=>B('Crew')}>Crew directory</button><button onClick={()=>open('Notifications')}>Updates</button></div></>}
 </section>}
 {tab==='Board'&&<><div className="row heading"><h2>Task board</h2><div className="actions">{org&&<button className="soft" onClick={()=>open('AI planner')}><Sparkles/>AI planner</button>}{manager&&<button className="primary" onClick={()=>open('New task')}><Plus/>New task</button>}</div></div>
 <div className="actions filters">{['All','Mine',...new Set(tasks.map(t=>t.team))].map(x=><button className={filter===x?'on':''} key={x} onClick={()=>L(x)}>{x}</button>)}</div>
 <div className="board">{statuses.map(s=>{const list=tasks.filter(t=>t.status===s&&(filter==='All'||(filter==='Mine'?t.assignee===data.user:t.team===filter)));return <section key={s} className={'lane '+s}><h3><u/>{s}<em>{list.length}</em></h3>{list.map(card)}{!list.length&&<p className="empty">No tasks here</p>}</section>})}</div></>}
 {tab==='Crew'&&<><div className="row heading"><h2>Team directory</h2>{org&&<button className="primary" onClick={()=>open('Invite people')}><Plus/>Invite</button>}</div>
 {pending.map(m=><section className="panel" key={m.id}><b>{m.name} · awaiting approval</b>{m.designation&&<p>{m.designation}</p>}<Form submit={v=>save('approve',{...v,id:m.id})}><select name="role"><option>volunteer</option><option>coordinator</option><option>lead</option><option>gate</option></select><input name="team" required placeholder="Team"/><input name="designation" required placeholder="Designation"/><button className="primary">Approve member</button></Form></section>)}
 <input type="search" placeholder="Search by name, team or role" value={search} onChange={e=>U(e.target.value)}/><div className="grid gap-4 md:grid-cols-3 mt-4">{members.filter(m=>[m.name,m.designation,m.team,m.role].join(' ').toLowerCase().includes(search.toLowerCase())).map(m=><section className="panel" key={m.id}><b><i>{initials(m.name)}</i>{m.name}</b><p>{m.designation} · {m.team}</p><a href={'tel:'+m.phone}><Phone/>{m.phone}</a></section>)}</div></>}
 {tab==='Assistant'&&<div className="grid gap-5 md:grid-cols-2 mt-6"><section className="panel"><h2>Ask your crew</h2><Form submit={v=>work(async()=>Q(await api('ask',v)))}><input name="text" required placeholder="Who is handling the stage?"/><button className="primary"><Send/>Ask</button></Form>{answer.answer&&<p>{answer.sample?'Demo example · ':''}{answer.answer}</p>}{person(answer.contact)&&<a href={'tel:'+person(answer.contact)?.phone}><Phone/>Call {person(answer.contact)?.name}</a>}</section>
 {manager&&<section className="panel"><h2>Follow up</h2><p>{late.length} stuck or overdue</p>{late.map(t=><button className="row w-full" key={t.id} onClick={()=>{S(t.id);open('Review nudge');work(async()=>Q(await api('nudge',{id:t.id})))}}>{t.title}<ArrowRight/></button>)}</section>}</div>}
 {tab==='Gate'&&<Gate api={api} lead={role==='lead'} key={event+role}/>}</>}
 </>}
 </main>
 {modal&&<div className="overlay"><section className="panel dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="row"><h2 id="dialog-title">{modal}</h2><button onClick={()=>open()} title="Close"><X/></button></div>
 {modal==='Profile'&&<Form submit={v=>work(async()=>{const x=await api('profile',v);M(x.me);open();setSaved('Profile saved.')})}><p>{me.email||'Verified account'} · {roleName(role)||'No approved event role'}</p><label>Full name and surname<input name="name" defaultValue={me.full_name} autoComplete="name" required/></label><label>Phone (optional)<input name="phone" type="tel" defaultValue={me.phone} autoComplete="tel"/></label><button className="primary" disabled={busy}>Save profile</button></Form>}
 {modal==='Settings'&&<div className="settings-actions"><b>Appearance</b><button onClick={()=>{localStorage.theme=dark?'light':'dark';K(!dark)}}>{dark?'Use light theme':'Use dark theme'}</button><b>Install on your device</b><button onClick={()=>install?install.prompt():open('Install CrewPass')}>Install options</button></div>}
 {modal==='Organizer task desk'&&org&&<div className="settings-actions"><p>Assign from your organizer account. The selected lead becomes the task owner.</p><button className="primary" disabled={!leads.length} onClick={()=>open('Assign to a lead')}>Assign to a lead</button>{!leads.length&&<small>Approve a crew member as Lead first.</small>}<button onClick={()=>open('New task')}>Assign to any crew member</button><button onClick={()=>{open();B('Board')}}>View all tasks</button></div>}
 {modal==='Entry overview'&&org&&<><p><b>{data.entry?.admitted??0}</b> checked in of <b>{data.entry?.registered??0}</b> registered.</p><p>Gate staff scan. Leads handle manual entry. Private selfies aren’t shown here.</p></>}
 {modal==='Edit schedule'&&org&&<Form submit={v=>save('schedule_save',{...v,id:slot?.id,starts_at:new Date(v.starts_at).toISOString(),ends_at:new Date(v.ends_at).toISOString()})}><label>Session title<input name="title" required defaultValue={slot?.title}/></label><label>Team<input name="team" required defaultValue={slot?.team}/></label><label>Location<input name="venue" required defaultValue={slot?.venue}/></label><label>Starts at (local time)<input type="datetime-local" name="starts_at" required defaultValue={slot?local(slot.starts_at):''}/></label><label>Ends at (local time)<input type="datetime-local" name="ends_at" required defaultValue={slot?local(slot.ends_at):''}/></label><button className="primary" disabled={busy}>Publish schedule item</button></Form>}
 {modal==='Install CrewPass'&&<p>On iPhone, open in Safari and tap Share → Add to Home Screen. On Android, open Chrome’s menu and choose Install app or Add to Home screen.</p>}
 {modal==='Create event'&&<Form submit={v=>save('create',{...v,methods:['any','college','organisation'].filter(k=>v[k])})}>{profile}<label>Event name<input required name="title"/></label><label>Date<input required type="date" name="date"/></label><label>Venue<input required name="venue"/></label><b>Email OTP verification</b>{['any','college','organisation'].map(k=><label className="check" key={k}><input name={k} type="checkbox" defaultChecked={k==='any'}/>{k} email</label>)}<input name="domains" placeholder="Allowed domains, e.g. college.edu"/><small>Coming soon · Phone OTP, approved list and invite code</small><button className="primary">Create event</button></Form>}
 {modal==='Invite people'&&['crew','attendee'].map(x=><button key={x} onClick={()=>work(async()=>{await navigator.clipboard.writeText(location.origin+'/?event='+event+'&join='+x);Q({copied:x})})}><Copy/>{answer.copied===x?'Copied':'Copy'} {x} link</button>)}
 {modal==='Notifications'&&(!notes.length?<p>You're all caught up.</p>:notes.map((n,i)=><button key={i} onClick={()=>{S(n.task);open('Task details')}}>{n.body}</button>))}
 {modal==='Task details'&&active&&<><h3>{active.title}</h3><p>{active.description}</p><p>{active.team} · {when(active.due_at)} · {active.status}</p>
 {manager?<Form submit={v=>save('owner',{...v,id:selected})}><select required name="assignee" defaultValue={active.assignee||''}>{peopleOptions}</select><button className="soft">Assign owner</button></Form>:<p>{person(active.assignee)?.name}</p>}
 {(manager||active.assignee===data.user)&&<div className="actions">{statuses.slice(1).map(x=><button key={x} className="soft" onClick={()=>save('status',{id:selected,status:x})}>{x==='accepted'?'Accept':x==='done'?'Mark done':'Stuck'}</button>)}</div>}
 <h3>Discussion</h3>{messages.filter(m=>m.task===selected).map(m=><p key={m.id}>{person(m.author)?.name} · {m.body}</p>)}<Form submit={v=>save('message',{id:selected,...v})}><input required name="body" placeholder="Write an update"/><button className="primary">Send update</button></Form></>}
 {modal==='Review nudge'&&answer.answer&&<Form submit={v=>save('message',{id:selected,...v})}><p>{answer.sample?'Demo · ':''}Suggested helper · {person(answer.contact)?.name||'None available'}</p><textarea name="body" defaultValue={answer.answer} required/><button className="primary">Approve and send</button></Form>}
 {modal==='AI planner'&&!draft.length&&<Form submit={v=>work(async()=>review(await api('plan',v)))}><textarea name="text" required placeholder="Describe your event, audience, timing and teams…"/><button className="primary"><Sparkles/>Draft plan</button></Form>}
 {modal==='Assign to a lead'&&org&&!draft.length&&<button className="primary" onClick={()=>A([{}])}>Type lead assignment<ArrowRight/></button>}
 {modal==='New task'&&!draft.length&&<><button className="soft" onClick={()=>work(record)}>{recording?<AudioLines/>:<Mic/>}{recording?'Stop and extract':'Record voice note'}</button><button disabled={recording} onClick={()=>A([{}])}>Type assignment<ArrowRight/></button></>}
 {!!draft.length&&<Form submit={()=>save('assign',{tasks:draft.map(t=>({...t,due_at:new Date(t.due_at).toISOString()})),plan:modal==='AI planner',leadOnly:modal==='Assign to a lead'})}>{answer.sample&&<p>Sample plan · Gemini is disconnected</p>}{draft.map((t,i)=>{
 const set=(key:string,value:string)=>A(draft.map((x,j)=>i===j?{...x,[key]:value}:x))
 return <fieldset key={i}><div className="row"><b>Task {i+1}</b><button type="button" onClick={()=>A(draft.filter((_,j)=>i!==j))}>Remove</button></div>
 {['title','team','description','due_at'].map(k=><label key={k}>{k==='due_at'?'Deadline':k}<input type={k==='due_at'?'datetime-local':'text'} required={k!=='description'} value={t[k]||''} onChange={e=>set(k,e.target.value)}/></label>)}
 <label>{t.owner&&!t.assignee?'Confirm owner · '+t.owner:'Owner'}<select value={t.assignee||''} required={modal!=='AI planner'} onChange={e=>set('assignee',e.target.value)}>{peopleOptions}</select></label></fieldset>})}<button className="primary" disabled={busy}><Check/>Approve and save</button></Form>}
 </section></div>}
 </div>
}
