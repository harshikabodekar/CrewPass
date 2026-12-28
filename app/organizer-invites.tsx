'use client'
import {useEffect,useRef,useState,type FormEvent} from 'react'
import {InviteEmail} from './invite-email'
import {organizerInviteLink} from '../lib/organizer-invite-link.mjs'

type Api=(action:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<any>
type Invite={id:string;email:string;active:boolean;expiresAt:string}
type Pending={event:string;invite:string}
const problem=(error:unknown)=>error instanceof Error?error.message:'Could not complete the request. Try again.'

export function OrganizerInvites({event,api,eventName}:{event:string;api:Api;eventName?:string}){
 const [items,setItems]=useState<Invite[]>([]),[link,setLink]=useState(''),[boundEmail,setBoundEmail]=useState(''),[busy,setBusy]=useState(false)
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState('')
 const flight=useRef(false)
 const latest=useRef(api);latest.current=api
 async function load(signal?:AbortSignal){const x=await latest.current('organizer_invite_list',{event},signal);if(!signal?.aborted)setItems(x.items)}
 function run(fn:()=>Promise<void>){
  if(flight.current)return
  flight.current=true;setBusy(true);setError('');setNotice('')
  void fn().catch(e=>setError(problem(e))).finally(()=>{flight.current=false;setBusy(false)})
 }
 useEffect(()=>{
  const controller=new AbortController()
  void load(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(problem(e))})
  return ()=>controller.abort()
 },[event])
 function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget
  const email=String(new FormData(form).get('inviteEmail')??'')
  run(async()=>{
   const x=await latest.current('organizer_invite_create',{event,email})
   setBoundEmail(email.trim());setLink(organizerInviteLink(location.origin,event,x.token))
   form.reset()
   await load()
  })
 }
 return <div className="settings-actions">
  <p>Invite a teammate to help run this event. Only the verified email you enter can accept the link. The link expires after 7 days.</p>
  <form onSubmit={create}>
   <label>Co-organizer email<input name="inviteEmail" type="email" required maxLength={254} placeholder="teammate@example.com"/></label>
   <button className="primary" disabled={busy}>Create invite link</button>
  </form>
  {link&&<><label>Invite link<input readOnly value={link} onFocus={e=>e.currentTarget.select()}/></label>
   <button type="button" onClick={()=>run(async()=>{await navigator.clipboard.writeText(link);setNotice('Link copied. Share it privately with your teammate.')})}>Copy invite link</button><InviteEmail key={link} role="co-organizer" eventName={eventName} link={link} boundEmail={boundEmail}/></>}
  {error&&<><p role="alert">{error}</p><button type="button" disabled={busy} onClick={()=>run(()=>load())}>Refresh invite list</button></>}
  {notice&&<p role="status">{notice}</p>}
  {items.length>0&&<h3>Co-organizer access</h3>}
  {items.map(item=><section className="panel" key={item.id}>
   <p style={{overflowWrap:'anywhere'}}>{item.email} · {item.active?'Has access':'Invite pending'}</p>
   {confirm===item.id?<div className="actions"><button type="button" disabled={busy} onClick={()=>run(async()=>{
    await latest.current('organizer_invite_revoke',{event,id:item.id})
    setConfirm('');setLink('');await load()
   })}>{item.active?'Confirm remove access':'Confirm revoke invite'}</button><button type="button" onClick={()=>setConfirm('')}>Cancel</button></div>
    :<button type="button" disabled={busy} onClick={()=>setConfirm(item.id)}>{item.active?'Remove access':'Revoke invite'}</button>}
  </section>)}
 </div>
}

export function AcceptOrganizerInvite({pending,api,name,onOpen,cancel}:{pending:Pending;api:Api;name?:string;onOpen:()=>void;cancel:()=>void}){
 const [status,setStatus]=useState<{name:string;accepted:boolean}|null>(null),[error,setError]=useState('')
 const [busy,setBusy]=useState(false),[attempt,retry]=useState(0)
 const latest=useRef(api);latest.current=api
 const flight=useRef(false)
 useEffect(()=>{
  const controller=new AbortController()
  setError('');setStatus(null)
  void latest.current('organizer_invite_check',pending,controller.signal).then(x=>{if(!controller.signal.aborted)setStatus(x)})
   .catch(e=>{if(!controller.signal.aborted)setError(problem(e))})
  return ()=>controller.abort()
 },[pending.event,pending.invite,attempt])
 function accept(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(flight.current)return
  flight.current=true;setBusy(true);setError('')
  const displayName=name||String(new FormData(e.currentTarget).get('displayName')??'')
  void latest.current('organizer_invite_accept',{...pending,name:displayName}).then(onOpen)
   .catch(e=>setError(problem(e))).finally(()=>{flight.current=false;setBusy(false)})
 }
 return <section className="panel narrow">
  <h2>Co-organizer invitation</h2>
  {error&&<p role="alert">{error}</p>}
  {status?<><p>{status.accepted?'You already have co-organizer access to':'You’re invited to help run'} <strong>{status.name}</strong>.</p>
   {status.accepted?<button type="button" className="primary" onClick={onOpen}>Open event</button>
    :<form onSubmit={accept}>{!name&&<label>Full name<input required name="displayName" maxLength={120} autoComplete="name"/></label>}
    <button className="primary" disabled={busy}>Accept invite</button></form>}</>
   :error?<button type="button" onClick={()=>retry(n=>n+1)}>Check invite again</button>:<p role="status">Checking your invitation…</p>}
  <button type="button" disabled={busy} onClick={cancel}>Back to my events</button>
 </section>
}
