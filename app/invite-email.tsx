'use client'
import {useState} from 'react'
import {inviteMailDraft,inviteMailto,inviteGmailDraft} from '../lib/invite-email.mjs'

export function InviteEmail({eventName,role,link,boundEmail='',initiallyOpen=false}:{eventName?:string;role:string;link:string;boundEmail?:string;initiallyOpen?:boolean}){
 const defaults=inviteMailDraft({eventName,role,link})
 const [to,T]=useState(boundEmail),[subject,S]=useState(defaults.subject),[message,M]=useState(defaults.message),[error,E]=useState('')
 function compose(gmail=false){
  E('')
  try{
   const input={to,subject,message,link,boundEmail}
   if(gmail)window.open(inviteGmailDraft(input),'_blank','noopener,noreferrer')
   else window.location.href=inviteMailto(input)
  }
  catch(e){E(e instanceof Error?e.message:'Could not prepare the email.')}
 }
 return <details open={initiallyOpen||undefined} className="panel invite-email-draft" style={{minWidth:0}}>
  <summary style={{cursor:'pointer',padding:'10px 0',fontWeight:700}}>Invite by email</summary>
  <p>Open a draft in your email app or Gmail. The selected mail provider receives the draft only when you click; CrewPass does not send it automatically.</p>
  <div style={{display:'grid',gap:10}}>
   <label>To<input type="email" value={to} onChange={e=>T(e.target.value)} placeholder="recipient@example.com" maxLength={254}/></label>
   {boundEmail&&<small>This private invite can only be accepted by {boundEmail}. To invite someone else, create a new link.</small>}
   <label>Subject<input value={subject} onChange={e=>S(e.target.value)} maxLength={200}/></label>
   <label>Message<textarea aria-label="Message" value={message} onChange={e=>M(e.target.value)} maxLength={1500} rows={5}/></label>
   <small>Your generated link will be added below the message automatically.</small>
   <label>Invitation link<input value={link} readOnly onFocus={e=>e.currentTarget.select()}/></label>
   {error&&<p role="alert">{error}</p>}
   <button type="button" className="primary" onClick={()=>compose()}>Open email draft</button><button type="button" onClick={()=>compose(true)}>Open Gmail draft</button>
  </div>
 </details>
}
