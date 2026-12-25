import {sendNotification} from 'web-push'
import {after} from 'next/server'
import {admin,demo} from './store'
import {RequestInputError} from './ai-request.mjs'
import {safePushEndpoint,validatedPushSubscription,pushFailure} from './phone-push.mjs'

const env=()=>({
 publicKey:process.env.CREWPASS_PUSH_PUBLIC_KEY??'',
 privateKey:process.env.CREWPASS_PUSH_PRIVATE_KEY??'',
 subject:process.env.CREWPASS_PUSH_CONTACT??''
})
export function pushReady(){
 const k=env()
 return !demo&&process.env.CREWPASS_PUSH_ENABLED==='1'&&/^[\w-]{87}$/.test(k.publicKey)&&/^[\w-]{43}$/.test(k.privateKey)&&/^mailto:[^\s@]+@[^\s@]+$/.test(k.subject)
}
function pushError(status:number,message:string):never{
 throw new RequestInputError(status,'push_request_failed',message)
}
export async function phonePushAction(b:Record<string,unknown>,user:string){
 if(demo)return {enabled:false,subscribed:false}
 if(b.action==='push_status'){
  const enabled=pushReady(),endpoint=safePushEndpoint(b.endpoint)
  if(!enabled||!endpoint)return {enabled,publicKey:enabled?env().publicKey:undefined,subscribed:false}
  const x=await admin().from('phone_push_subscriptions').select('id').eq('user_id',user).eq('endpoint',endpoint).maybeSingle()
  if(x.error)pushError(503,'Could not check phone notifications. Try again.')
  return {enabled,publicKey:env().publicKey,subscribed:!!x.data}
 }
 if(b.action==='push_unsubscribe'){
  const endpoint=safePushEndpoint(b.endpoint)
  if(!endpoint)pushError(400,'This device subscription is not supported.')
  const x=await admin().from('phone_push_subscriptions').delete().eq('user_id',user).eq('endpoint',endpoint)
  if(x.error)pushError(503,'Could not turn off phone notifications. Try again.')
  return {ok:true}
 }
 if(!pushReady())pushError(503,'Phone notifications are not configured here yet.')
 const s=validatedPushSubscription(b.subscription)
 if(!s)pushError(400,'This browser’s notification subscription is not supported.')
 const x=await admin().rpc('phone_push_subscribe',{p_user:user,p_endpoint:s.endpoint,p_key:s.p256dh,p_auth:s.auth})
 if(x.error)pushError(503,'Could not turn on phone notifications. Try again.')
 if(x.data!==true)pushError(409,'Could not link this device. Try turning notifications off on another device or signing out of the previous account.')
 return {ok:true}
}

type Job={id:string;claim:string;attempts:number;event:string;kind:'task'|'announcement'|'help'|'help_claimed';source:string;subscription:string;endpoint:string;p256dh:string;auth_secret:string;eligible:boolean}
export async function drainPhonePush(){
 if(!pushReady())return {enabled:false,processed:0}
 const db=admin(), {data,error}=await db.rpc('claim_phone_push')
 if(error)throw Error('push claim failed')
 const jobs=(data??[]) as Job[]
 const k=env()
 const process=async (job:Job)=>{
  const current=()=>db.from('phone_push_outbox').delete().eq('id',job.id).eq('claim',job.claim)
  const endpoint=safePushEndpoint(job.endpoint)
  if(!job.eligible||!endpoint){await current();return}
  // Drop removed subscriptions as close to delivery as possible.
  const [sub,lease]=await Promise.all([
   db.from('phone_push_subscriptions').select('id').eq('id',job.subscription).eq('endpoint',endpoint).maybeSingle(),
   db.from('phone_push_outbox').select('id').eq('id',job.id).eq('claim',job.claim).maybeSingle()
  ])
  if(sub.error||lease.error||!lease.data)return
  if(!sub.data){await current();return}
  try{
   await sendNotification({endpoint,keys:{p256dh:job.p256dh,auth:job.auth_secret}},
    JSON.stringify({kind:job.kind,event:job.event,id:job.id,...(job.kind==='help'||job.kind==='help_claimed'?{task:job.source}:{})}),
    {TTL:300,urgency:'normal',timeout:2200,vapidDetails:{subject:k.subject,publicKey:k.publicKey,privateKey:k.privateKey}})
  }catch(error){
   const status=typeof (error as {statusCode?:unknown})?.statusCode==='number'?(error as {statusCode:number}).statusCode:undefined
   const reason=pushFailure(status)
   // Never log the capability endpoint, keys or provider response.
   console.warn(JSON.stringify({event:'phone_push_delivery_failure',status:status??null,reason}))
   if(reason==='gone'){await db.from('phone_push_subscriptions').delete().eq('id',job.subscription).eq('endpoint',endpoint);return}
   if(reason==='retry'&&job.attempts<3){
    await db.from('phone_push_outbox').update({due:new Date(Date.now()+30_000*job.attempts).toISOString(),claim:null}).eq('id',job.id).eq('claim',job.claim)
    return
   }
  }
  await current()
 }
 for(let i=0;i<jobs.length;i+=5)await Promise.all(jobs.slice(i,i+5).map(process))
 return {enabled:true,processed:jobs.length}
}

export function nudgePhonePush(){
 if(pushReady())after(async()=>{try{await drainPhonePush()}catch{console.warn('CrewPass push queue could not be processed.')}})
}
