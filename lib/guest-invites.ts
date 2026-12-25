import {admin,demo,insert,redeemDemoGuestInvite,rows,update} from './store'
import {completeRegistration} from './register-attendee'
import {guestInviteAvailable,guestInviteSettings,guestTokenHash,newGuestToken} from './guest-invite-policy.mjs'

export async function guestInviteAction(b:any,event:string,user:string,role:string,memberPresent:boolean){
 if(b.action==='guest_invite_check'){
  if(memberPresent&&role!=='attendee')throw Error('This invite does not change the role you already have.')
  const invite=(await rows('guest_invites',{event,token_hash:guestTokenHash(b.invite)}))[0]
  if(!guestInviteAvailable(invite))throw Error('This guest invite is unavailable.')
  return {title:invite.title}
 }
 if(role!=='organiser')throw Error('Only the organizer can manage guest invites.')
 if(b.action==='guest_invite_create'){
  const config=guestInviteSettings(b)
  const active=(await rows('guest_invites',{event})).filter(row=>guestInviteAvailable(row)).length
  if(active>=25)throw Error('Revoke an invite before making another.')
  const token=newGuestToken()
  const id=await insert('guest_invites',[{event,created_by:user,token_hash:guestTokenHash(token),...config,uses:0}])
  return {id,token}
 }
 if(b.action==='guest_invite_revoke'){
  if(typeof b.id!=='string'||!/^[0-9a-f-]{36}$/i.test(b.id))throw Error('Choose an invite to revoke.')
  await update('guest_invites',{event,id:b.id},{revoked_at:new Date().toISOString()})
  return {ok:true}
 }
 const invites=(await rows('guest_invites',{event})).map(({id,title,expires_at,max_uses,uses,revoked_at})=>({id,title,expires_at,max_uses,uses,revoked_at}))
 return {invites:invites.sort((a,b)=>String(b.expires_at).localeCompare(String(a.expires_at)))}
}
export async function redeemGuestInvite(token:unknown,event:string,user:string,method:string,path:string){
 const hash=guestTokenHash(token)
 if(demo){redeemDemoGuestInvite(event,user,hash,{method,selfie_path:path,consent_at:new Date().toISOString()});return}
 return completeRegistration(event,user,path,async()=>{
  const {error}=await admin().rpc('redeem_guest_invite',{e:event,attendee:user,invite_hash:hash,verification_method:method,photo_path:path})
  return {ok:!error,errorCode:error?.code}
 },'Could not use this guest invite. It may be expired, full or revoked, or you may already be registered.')
}