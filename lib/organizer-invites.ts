import {createHash,randomBytes} from 'node:crypto'
import {admin,demo} from './store'
import {RequestInputError} from './ai-request.mjs'

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const errors:Record<string,[number,string]>={
 unavailable:[404,'This co-organizer invite is unavailable. Ask the event owner for a new link.'],
 wrong_email:[403,'Sign in with the email address the event owner invited.'],
 existing_role:[409,'This account already has an event role. Its role was not changed.'],
 owner_only:[403,'Only the event owner can manage co-organizer access.'],
 already_invited:[409,'That email already has a live invite or access. Revoke it to create another link.'],
 invite_limit:[409,'This event has reached its limit of 30 co-organizers and pending invites.'],
 invalid_name:[400,'Enter a display name of 1 to 120 characters.']
}
function fail(code:string,status?:number,message?:string):never{
 const defaults=errors[code]??errors.unavailable
 throw new RequestInputError(status??defaults[0],'organizer_invite_'+code,message??defaults[1])
}
export async function organizerInviteAction(b:Record<string,unknown>,user:string,verifiedEmail:string){
 const action=String(b.action).slice('organizer_invite_'.length)
 if(demo)fail('not_demo',403,'Co-organizer invitations require verified accounts and are unavailable in demo mode.')
 if(typeof b.event!=='string'||!uuid.test(b.event))fail('invalid_event',400,'Choose a valid event.')
 const email=typeof b.email==='string'?b.email.trim().toLowerCase():''
 if(action==='create'&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254))fail('invalid_email',400,'Enter a valid email address.')
 if(action==='revoke'&&(typeof b.id!=='string'||!uuid.test(b.id)))fail('invalid_id',400,'Choose an invite.')
 let token:string|null=null
 if(action==='check'||action==='accept'){
  if(typeof b.invite!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(b.invite))fail('unavailable')
  token=b.invite
 }
 if(action==='create')token=randomBytes(32).toString('base64url')
 const name=typeof b.name==='string'?b.name.trim():''
 if(action==='accept'&&(!name||name.length>120))fail('invalid_name')
 const {data,error}=await admin().rpc('organizer_invite_action',{
  p_event:b.event,p_actor:user,p_action:action,p_verified_email:verifiedEmail,p_name:name||null,
  p_email:action==='create'?email:null,p_hash:token?createHash('sha256').update(token).digest('hex'):null,
  p_invite:action==='revoke'?b.id:null
 })
 if(error||!data)fail('service',503,'Could not complete this co-organizer request. Try again.')
 if(typeof data.error==='string')fail(data.error)
 return action==='create'?{id:data.id,token}:data
}
