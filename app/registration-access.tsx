'use client'

import {useId, useState} from 'react'
import './registration-access.css'

type AccessMode = 'any' | 'domains' | 'invite'
type AccessSettings = {accessMode?: AccessMode; domains?: string[]}

const choices: {value: AccessMode; label: string; detail: string}[] = [
 {value:'any',label:'Any verified email',detail:'Accept a personal, student or work email after verification.'},
 {value:'domains',label:'Approved email domains',detail:'Only accept verified email addresses from the colleges or organizations you list.'},
 {value:'invite',label:'Invite only',detail:'Require an attendee invitation and a verified email. A public page can still be visible to everyone.'}
]

export function RegistrationAccessFields({initial}:{initial?:AccessSettings}) {
 const id=useId()
 const [mode,setMode]=useState<AccessMode>(initial?.accessMode||'any')
 const [domains,setDomains]=useState(initial?.domains?.join(', ')||'')

 return <fieldset className="registration-access" aria-describedby={id+'-intro'}>
  <legend>Who can register?</legend>
  <p id={id+'-intro'}>This controls who can register for an entry pass, not who can see the event page.</p>
  <div className="registration-access-choices">
   {choices.map(({value,label,detail})=><label key={value} className={mode===value?'is-selected':undefined} htmlFor={id+'-'+value}>
    <input id={id+'-'+value} name="accessMode" type="radio" value={value} checked={mode===value} onChange={()=>setMode(value)} aria-label={label} aria-describedby={id+'-note-'+value}/>
    <span><strong>{label}</strong><small id={id+'-note-'+value}>{detail}</small></span>
   </label>)}
  </div>
  {mode==='domains'&&<div className="registration-access-detail">
   <label htmlFor={id+'-domains'}>Allowed email domains</label>
   <input id={id+'-domains'} name="domains" type="text" maxLength={500} required spellCheck={false} autoCapitalize="none" value={domains} onChange={e=>setDomains(e.target.value)} placeholder="students.college.edu, example.org" aria-describedby={id+'-domains-help'}/>
   <small id={id+'-domains-help'}>Enter domains only, not full email addresses. Separate multiple domains with commas.</small>
  </div>}
  {mode==='invite'&&<p className="registration-access-detail">Share an attendee invite from the organizer dashboard. It does not grant crew permissions or waive ticket pricing.</p>}
 </fieldset>
}
