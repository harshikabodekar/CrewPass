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
 return modes.includes(mode)?mode:event?.verification_methods?.includes('any')?'any':'domains'
}
export function accessBlock(event,email,hasInvite=false){
 const domain=emailDomain(email),mode=modeForEvent(event)
 if(!domain)return 'Use a verified email address.'
 if(mode==='invite'&&!hasInvite)return 'Registration is invite-only. Ask the organizer for a guest invitation link.'
 if(mode==='domains'&&!event?.allowed_email_domains?.includes(domain))return 'Use a verified email from an approved college or organization domain.'
 return ''
}
