const inviteKey='crewpass.organizerInvite'
const payload=/^([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([A-Za-z0-9_-]{43})$/i
export function parseOrganizerInvite(value){
 const match=payload.exec(value??'')
 return match?{event:match[1].toLowerCase(),invite:match[2]}:null
}
export function readOrganizerInvite(href,storage){
 const url=new URL(href)
 const prefix='#co-organizer='
 if(url.hash.startsWith(prefix)){
  const raw=url.hash.slice(prefix.length)
  const pending=parseOrganizerInvite(raw)
  if(pending)storage.setItem(inviteKey,raw)
  else storage.removeItem(inviteKey)
  return {pending,scrub:true,invalid:!pending}
 }
 // Do not allow a pending co-organizer invitation to intercept a different invite.
 return {pending:url.searchParams.has('join')||url.searchParams.has('event')?null:parseOrganizerInvite(storage.getItem(inviteKey)),scrub:false,invalid:false}
}
export function clearOrganizerInvite(storage){storage.removeItem(inviteKey)}
export function organizerInviteLink(origin,event,token){
 const url=new URL('/',origin)
 url.hash='co-organizer='+event+'.'+token
 return url.href
}
