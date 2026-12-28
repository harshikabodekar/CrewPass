'use client'
import {useEffect,useState} from 'react'
import {InviteEmail} from './invite-email'

type Invoke=(action:string,body?:Record<string,unknown>)=>Promise<any>
type GuestInvite={id:string,title:string,expires_at:string,max_uses:number,uses:number,revoked_at?:string}
const key=(event:string)=>'crewpass-guest-invite:'+event
export function readGuestInvite(url:URL){
 const event=url.searchParams.get('event')
 if(!event||url.searchParams.get('join')!=='guest')return ''
 const token=new URLSearchParams(url.hash.slice(1)).get('invite')
 if(token!==null){
  try{sessionStorage.setItem(key(event),token)}catch{}
  const clean=new URL(url);clean.hash=''
  window.history.replaceState(null,'',clean)
  return token
 }
 try{return sessionStorage.getItem(key(event))||''}catch{return ''}
}
export function forgetGuestInvite(event:string){
 try{sessionStorage.removeItem(key(event))}catch{}
}
const errorMessage=(e:unknown)=>e instanceof Error?e.message:'Please try again.'
export function GuestInviteNotice({api,invite,onValidity}:{api:Invoke,invite:string,onValidity:(valid:boolean)=>void}){
 const [name,N]=useState(''),[error,E]=useState('')
 useEffect(()=>{
  let current=true;
  if(!invite){E('No guest invite found. Ask the organizer for the full link.');onValidity(false);return}
  api('guest_invite_check',{invite}).then(x=>{if(current){N(x.title);onValidity(true)}}).catch(e=>{if(current){E(errorMessage(e));onValidity(false)}})
  return ()=>{current=false}
 },[invite])
 return <section className="panel" aria-live="polite"><b>{error?'Guest invite unavailable':name?'Guest invite: '+name:'Checking your guest invite…'}</b><p>{error||'Finish the normal email and selfie check. This invitation is for attendee entry only and does not change the ticket price or provide crew access.'}</p></section>
}
export function SpecialInvites({api,event,eventName}:{api:Invoke,event:string;eventName?:string}){
 const [items,I]=useState<GuestInvite[]>([]),[url,U]=useState(''),[error,E]=useState(''),[status,S]=useState(''),[busy,B]=useState(false)
 const refresh=async()=>I((await api('guest_invite_list')).invites)
 useEffect(()=>{void refresh().catch(e=>E(errorMessage(e)))},[event])
 const handle=async(fn:()=>Promise<void>)=>{E('');S('');B(true);try{await fn()}catch(e){E(errorMessage(e))}finally{B(false)}}
 return <section className="special-invites">
  <p>Create a limited-use attendee link for faculty, judges or other guests. Invites do not skip verification or ticket prices and never grant staff permissions.</p>
  <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));void handle(async()=>{
   const {token}=await api('guest_invite_create',data)
   U(location.origin+'/?event='+encodeURIComponent(event)+'&join=guest#invite='+token)
   form.reset();await refresh()
  })}}>
   <label>Invite label<input name="title" placeholder="Faculty and judges" required maxLength={80}/></label>
   <label>Expires in (hours)<input name="hours" type="number" min="1" max="336" defaultValue="72" required/></label>
   <label>Maximum redemptions<input name="maxUses" type="number" min="1" max="500" defaultValue="10" required/></label>
   <button className="primary" disabled={busy}>Generate guest link</button>
  </form>
  {url&&<div className="panel"><label>Copy this private link now<input readOnly value={url} onFocus={e=>e.target.select()}/></label>
   <button type="button" onClick={()=>void handle(async()=>{await navigator.clipboard.writeText(url);S('Guest link copied.')})}>Copy guest link</button><InviteEmail key={url} role="guest" eventName={eventName} link={url}/></div>}
  {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
  <h3>Guest invites</h3>
  {!items.length&&<p>No guest invites yet.</p>}
  {items.map(i=>{
   const active=!i.revoked_at&&Date.parse(i.expires_at)>Date.now()&&i.uses<i.max_uses
   return <div className="row" key={i.id}><div><b>{i.title}</b><p>{i.uses}/{i.max_uses} used · {i.revoked_at?'Revoked':active?'Expires '+new Date(i.expires_at).toLocaleString():'Unavailable'}</p></div>
   {active&&<button disabled={busy} onClick={()=>void handle(async()=>{await api('guest_invite_revoke',{id:i.id});U('');await refresh();S('Guest link revoked.')})}>Revoke</button>}</div>
  })}
 </section>
}