'use client'
import {useState} from 'react'
import {Copy,Mail} from 'lucide-react'
import {InviteEmail} from './invite-email'

type Role='lead'|'coordinator'|'attendee'
type Api=(action:string,body?:Record<string,unknown>)=>Promise<any>
export function InviteLinks({event,eventName,inviteOnly,api}:{event:string;eventName?:string;inviteOnly:boolean;api:Api}){
 const roles:Role[]=inviteOnly?['lead','coordinator']:['lead','coordinator','attendee']
 const [links,L]=useState<Partial<Record<Role,string>>>({}),[openDraft,D]=useState<Role|null>(null),[busy,B]=useState<Role|null>(null),[status,S]=useState(''),[error,E]=useState('')
 async function prepare(role:Role,email:boolean){
  if(busy)return
  B(role);E('');S('')
  try{
   const u=new URL('/',location.origin)
   u.searchParams.set('event',event);u.searchParams.set('join',role)
   if(role!=='attendee'){
    const {token}=await api('crew_invite_link',{role})
    if(typeof token!=='string'||!token)throw Error('Could not create an invite link.')
    u.searchParams.set('crewInvite',token)
   }
   const link=u.href
   L(previous=>({...previous,[role]:link}))
   if(email)D(role)
   else {D(null);try{await navigator.clipboard.writeText(link);S('Copied '+(role==='attendee'?'participant':role)+' link.')}catch{S('Link prepared. Select and copy it below.')}}
  }catch(e){E(e instanceof Error?e.message:'Could not prepare invite. Try again.')}
  finally{B(null)}
 }
 return <div style={{display:'grid',gap:12,minWidth:0}}>
  {roles.map(role=>{
   const label=role==='attendee'?'participant':role
   return <section className="panel" key={role} style={{minWidth:0}}>
    <strong>{label==='participant'?'Participant':label==='lead'?'Lead':'Coordinator'}</strong>
    <div className="actions">
     <button type="button" disabled={busy!==null} onClick={()=>void prepare(role,false)}><Copy/>Copy {label} link</button>
     <button type="button" disabled={busy!==null} onClick={()=>void prepare(role,true)}><Mail/>Email {label} link</button>
    </div>
    {links[role]&&(openDraft===role?<InviteEmail key={links[role]} role={label} eventName={eventName} link={links[role]!} initiallyOpen/>:<label>Invite link<input readOnly value={links[role]} onFocus={e=>e.currentTarget.select()}/></label>)}
   </section>
  })}
  {busy&&<p role="status">Preparing invite…</p>}
  {status&&<p role="status">{status}</p>}
  {error&&<p role="alert">{error}</p>}
 </div>
}
