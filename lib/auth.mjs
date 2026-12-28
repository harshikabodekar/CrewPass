/** Carry only known invitation params back to this same app after OAuth. */
export function oauthReturnTo(current) {
 const source = new URL(current)
 const target = new URL('/', source.origin)
 const event = source.searchParams.get('event')
 const join = source.searchParams.get('join')
 if (event && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(event)) {
  target.searchParams.set('event', event)
  const help=source.searchParams.get('help')
  if(help&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(help))target.searchParams.set('help',help)
  if (['crew','attendee','lead','coordinator'].includes(join)) target.searchParams.set('join', join)
  const invite=source.searchParams.get('crewInvite')
  if(['crew','lead','coordinator'].includes(join)&&validCrewInviteParameter(invite))target.searchParams.set('crewInvite',invite)
 }
 return target.href
}

/** Only inspect AMR after server-side verification of the Supabase JWT. */
export function hasEmailOtp(amr) {
 return Array.isArray(amr) && amr.some(entry => (typeof entry === 'string' ? entry : entry?.method) === 'otp')
}
/** Recheck only the browser session that the server rejected, never a newer login. */
export async function revalidateRejectedSession(auth, rejectedToken) {
 const {data,error}=await auth.getSession()
 if (error||data.session?.access_token!==rejectedToken) return 'unchanged'
 // Calling getUser without a JWT lets the SDK discard a revoked current session.
 const {error:check}=await auth.getUser()
 return check?.name==='AuthSessionMissingError'?'ended':'unchanged'
}

const crewJoinRoles=['crew','lead','coordinator']
const crewInviteKey='crewpass.pendingCrewInvite'
const eventIdPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const crewInviteTTL=15*60*1000
const validCrewInviteParameter=value=>typeof value==='string'&&value.length<=180&&/^[A-Za-z0-9_.-]+$/.test(value)

/** Only accept CrewPass invitation URLs on the exact current origin. */
export function pastedInviteUrl(value,current){
 try{
  const source=new URL(value.trim()),origin=new URL(current).origin
  if(source.origin!==origin||source.pathname!=='/'||source.username||source.password)return null
  const event=source.searchParams.get('event'),join=source.searchParams.get('join')
  if(/^#co-organizer=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[A-Za-z0-9_-]{43}$/i.test(source.hash))return source.href
  if(!eventIdPattern.test(event??''))return null
  if(crewJoinRoles.includes(join)&&validCrewInviteParameter(source.searchParams.get('crewInvite')))return source.href
  if(join==='attendee'||join==='guest'&&new URLSearchParams(source.hash.slice(1)).has('invite'))return source.href
  return null
 }catch{return null}
}

export function crewInviteFromUrl(href){
 const url=new URL(href)
 const event=url.searchParams.get('event'),join=url.searchParams.get('join')
 const crewInvite=url.searchParams.get('crewInvite')
 return eventIdPattern.test(event??'')&&crewJoinRoles.includes(join)?{event,join,...(validCrewInviteParameter(crewInvite)?{crewInvite}:{})}:null
}

export function clearCrewOAuthInvite(storage){
 try{storage.removeItem(crewInviteKey)}catch{}
}

/** Save only navigation intent, not credentials or permissions. */
export function crewOAuthRedirect(href,storage,now=Date.now()){
 clearCrewOAuthInvite(storage)
 const invite=crewInviteFromUrl(href)
 if(invite){
  try{
   storage.setItem(crewInviteKey,JSON.stringify({...invite,at:now}))
   return new URL('/',href).href
  }catch{}
 }
 return oauthReturnTo(href)
}

export function restoreCrewOAuthInvite(href,storage,now=Date.now()){
 const url=new URL(href)
 if(url.pathname!=='/')return url
 // Another explicit invite or event always wins.
 if(url.searchParams.has('event')||url.searchParams.has('join')||url.searchParams.has('help')||url.hash.startsWith('#co-organizer=')){
  clearCrewOAuthInvite(storage);return url
 }
 if(url.searchParams.has('error')||url.hash.startsWith('#error=')){clearCrewOAuthInvite(storage);return url}
 if(!url.searchParams.get('code'))return url
 try{
  const saved=JSON.parse(storage.getItem(crewInviteKey)??'null')
  clearCrewOAuthInvite(storage)
  if(saved&&Number.isFinite(saved.at)&&saved.at<=now&&now-saved.at<=crewInviteTTL&&eventIdPattern.test(saved.event??'')&&crewJoinRoles.includes(saved.join)){
   url.searchParams.set('event',saved.event);url.searchParams.set('join',saved.join);if(validCrewInviteParameter(saved.crewInvite))url.searchParams.set('crewInvite',saved.crewInvite)
  }
 }catch{clearCrewOAuthInvite(storage)}
 return url
}

export function authFailureMessage(error,stage='send'){
 const code=typeof error?.code==='string'?error.code:''
 if(code==='over_email_send_rate_limit'||code==='over_request_rate_limit'||error?.status===429)return 'Too many code requests. Wait a minute and try again. If the email service is still limited, contact the organizer.'
 if(code==='email_address_not_authorized')return 'This event’s email service cannot send to this address yet. Contact the organizer.'
 if(stage==='verify'&&['otp_expired','validation_failed','bad_code_verifier'].includes(code))return 'That code is invalid or expired. Request a new code and try again.'
 if(error?.name==='AuthRetryableFetchError'||error?.status>=500)return 'Sign-in is temporarily unavailable. Check your connection and try again.'
 return stage==='verify'?'Could not verify this code. Check it or request a new one.':stage==='google'?'Google sign-in could not start. Try again or use email.':'Could not send a code. Check your address and whether you need to sign up.'
}
