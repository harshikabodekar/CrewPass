const modes=['any','domains','invite']
const domainPattern=/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i
export function emailDomain(email){
 if(typeof email!=='string')return ''
 const parts=email.trim().toLowerCase().split('@')
 return parts.length===2&&parts[0]&&domainPattern.test(parts[1])?parts[1]:''
}
export function parseRegistrationAccess(input={}){
 const mode=input.accessMode??(Array.isArray(input.methods)&&input.methods.includes('any')?'any':Array.isArray(input.methods)&&input.methods.some(m=>m==='college'||m==='organisation')?'domains':'')
 if(!modes.includes(mode))throw Error('Choose who can register.')
 const raw=typeof input.domains==='string'?input.domains.trim().toLowerCase():''
 const domains=[...new Set(raw.split(/[,\s]+/).filter(Boolean))]
 if(mode==='domains'&&(!domains.length||domains.length>20||raw.length>1000||domains.some(d=>!domainPattern.test(d))))throw Error('Enter 1 to 20 allowed email domains, without @ or wildcards.')
 return {mode,methods:mode==='domains'?['college','organisation']:['any'],domains:mode==='domains'?domains:[]}
}
export function modeForEvent(event){
 const mode=event?.experience?.accessMode
 // Domain restrictions must not be weakened by stale appearance/access metadata.
 if(mode==='invite')return 'invite'
 if(mode!=null&&!modes.includes(mode))return 'domains'
 if(mode==='domains'||event?.allowed_email_domains?.length||(Array.isArray(event?.verification_methods)&&!event.verification_methods.includes('any')))return 'domains'
 return mode==='any'||event?.verification_methods?.includes('any')?'any':'domains'
}
export function accessBlock(event,email,hasInvite=false){
 const domain=emailDomain(email),mode=modeForEvent(event)
 if(!domain)return 'Use a verified email address.'
 if(mode==='invite'&&!hasInvite)return 'Registration is invite-only. Ask the organizer for a guest invitation link.'
 if((mode==='domains'||event?.allowed_email_domains?.length)&&!event?.allowed_email_domains?.includes(domain))return 'Use a verified email from an approved college or organization domain.'
 return ''
}
export const participantCodeRequired='Use an email code to sign in before registering for a participant pass.'
export function participantIdentityBlock(event,email,hasEmailCode){
 return accessBlock(event,email,true)||(!hasEmailCode?participantCodeRequired:'')
}

/** Only organizer-selected email eligibility guidance is safe to reveal on a participant link. */
export function participantLoginPolicy(event){
  const mode=modeForEvent(event)
  const domains=Array.isArray(event?.allowed_email_domains)?[...new Set(event.allowed_email_domains.filter(d=>typeof d==='string'&&domainPattern.test(d)).map(d=>d.toLowerCase()))].slice(0,20):[]
  return {mode,domains:mode==='domains'||domains.length?domains:[]}
}
export function participantLoginHint(policy){
  if(policy.domains.length)return 'Sign in with your email ending in '+policy.domains.map(d=>'@'+d).join(' or ')+'.'
  if(policy.mode==='domains')return 'The organizer must configure an approved email domain before registration.'
  if(policy.mode==='invite')return 'Registration is invite-only. Use the email permitted by the organizer and your guest invitation.'
  return 'Sign in with a verified email address.'
}
export function participantLoginBlock(policy,email){
  if(!emailDomain(email))return 'Enter a valid email address.'
  if((policy.mode==='domains'||policy.domains.length)&&!policy.domains.includes(emailDomain(email)))return participantLoginHint(policy)
  return ''
}