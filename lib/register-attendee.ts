import {admin,demo,registerDemoAttendee,rows} from './store'
import {RequestInputError} from './ai-request.mjs'

type Registration={event:string,user:string,path:string,method:string,days:string[]|null}
type Outcome={ok:boolean,errorCode?:string}
/** Reconcile uncertain RPC results before removing a possibly committed selfie. */
export async function completeRegistration(event:string,user:string,path:string,write:()=>Promise<Outcome>,rejectionMessage='Registration could not be completed. Check the event requirements and try again.'){
 let rejected=false
 try{
  const result=await write()
  if(result.ok)return
  rejected=/^(23[0-9A-Z]{3}|P0001)$/.test(result.errorCode||'')
 }catch{/* A transport exception may have happened after the database commit. */}
 let existing
 try{existing=(await rows('registrations',{event,user}))[0]}catch{/* Retain private upload if status cannot be verified. */}
 if(existing?.selfie_path===path)return
 if(existing||rejected){
  // A different committed photo or definite database rollback makes THIS unique upload unused.
  try{await admin().storage.from('selfies').remove([path])}catch{/* Private orphan can be reconciled later. */}
  if(existing)throw new RequestInputError(409,'already_registered','You already registered. Refresh to open your pass.')
 }
 if(!rejected)throw new RequestInputError(503,'registration_unconfirmed','We could not confirm registration. Refresh to check for your pass before retrying.')
 throw new RequestInputError(400,'registration_rejected',rejectionMessage)
}
export async function registerAttendee(input:Registration){
 const {event,user,path,method,days}=input
 if(demo){registerDemoAttendee(event,user,{method,selfie_path:path,consent_at:new Date().toISOString(),admission_days:days});return}
 return completeRegistration(event,user,path,async()=>{
  const {data,error}=await admin().rpc('register_attendee',{p_event:event,p_user:user,p_photo:path,p_days:days})
  return {ok:!error&&typeof data==='string',errorCode:error?.code}
 })
}

