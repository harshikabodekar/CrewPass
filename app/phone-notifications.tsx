'use client'
import {useEffect,useRef,useState} from 'react'

type Api=(action:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<any>
const noPush=()=>!window.isSecureContext||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)
const iosDevice=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1
const installed=()=>matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone)
function browserKey(s:string){
 const padding='='.repeat((4-s.length%4)%4)
 return Uint8Array.from(atob((s+padding).replace(/-/g,'+').replace(/_/g,'/')),ch=>ch.charCodeAt(0))
}
export async function disconnectDevicePush(api:Api){
 if(noPush())return
 const registration=await navigator.serviceWorker.getRegistration()
 const current=await registration?.pushManager.getSubscription()
 if(!current)return
 const endpoint=current.endpoint
 // Disconnect at the browser even if the server cannot be reached.
 const local=current.unsubscribe()
 const server=api('push_unsubscribe',{endpoint},AbortSignal.timeout(2500))
 await Promise.allSettled([local,server])
}
export function PhoneNotificationSettings({api}:{api:Api}){
 const [state,setState]=useState<'checking'|'no-server'|'unsupported'|'install'|'on'|'off'>('checking')
 const [key,setKey]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [retry,setRetry]=useState(0)
 const [registration,setRegistration]=useState<ServiceWorkerRegistration|null>(null)
 const flight=useRef(false),latest=useRef(api);latest.current=api
 useEffect(()=>{
  const abort=new AbortController()
  if(iosDevice()&&!installed()){setState('install');return}
  if(noPush()){setState('unsupported');return}
  void (async()=>{
   const reg=await navigator.serviceWorker.getRegistration()
   const existing=await reg?.pushManager.getSubscription()
   const result=await latest.current('push_status',existing?{endpoint:existing.endpoint}:{},abort.signal)
   if(abort.signal.aborted)return
   setRegistration(reg??null);setKey(result.publicKey??'')
   setState(result.enabled?(result.subscribed&&Notification.permission==='granted'?'on':'off'):'no-server')
  })().catch(()=>{if(!abort.signal.aborted){setState('off');setError('Could not check notification settings. Try again.')}})
  return ()=>abort.abort()
 },[retry])
 async function enable(){
  if(flight.current||!key||!registration)return
  flight.current=true;setBusy(true);setError('')
  let created:PushSubscription|null=null
  try{
   const permission=await Notification.requestPermission()
   if(permission!=='granted'){setError('Notifications weren’t allowed. You can change the permission in your phone or browser settings.');return}
   const old=await registration.pushManager.getSubscription()
   // Reuse only the subscription already verified for this account; rotate orphaned ones.
   if(old)await old.unsubscribe()
   created=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:browserKey(key)})
   await latest.current('push_subscribe',{subscription:created.toJSON()})
   setState('on')
  }catch(e){if(created)await created.unsubscribe().catch(()=>{});setError(e instanceof Error?e.message:'Could not turn on notifications. Try again.')}
  finally{flight.current=false;setBusy(false)}
 }
 async function disable(){
  if(flight.current||!registration)return
  flight.current=true;setBusy(true);setError('')
  try{
   const old=await registration.pushManager.getSubscription()
   if(old){
    const local=old.unsubscribe()
    const server=latest.current('push_unsubscribe',{endpoint:old.endpoint},AbortSignal.timeout(2500))
    const results=await Promise.allSettled([local,server])
    if(results.every(result=>result.status==='rejected'))throw Error('Could not turn off notifications. Try again.')
   }
   setState('off')
  }catch(e){setError(e instanceof Error?e.message:'Could not turn off notifications. Try again.')}
  finally{flight.current=false;setBusy(false)}
 }
 return <section aria-label="Phone notifications" className="settings-actions">
  <b>Phone notifications</b>
  {state==='checking'&&<small role="status">Checking this device…</small>}
  {state==='no-server'&&<small>Phone notifications are not configured for this CrewPass environment yet.</small>}
  {state==='install'&&<small>On iPhone or iPad, tap Share → Add to Home Screen, then open CrewPass from its icon to turn on notifications.</small>}
  {state==='unsupported'&&<small>This browser can’t show CrewPass notifications. Try a supported browser over HTTPS.</small>}
  {state==='off'&&<>{key&&registration?<button type="button" disabled={busy} onClick={()=>void enable()}>Turn on phone notifications</button>:<button type="button" onClick={()=>{setError('');setState('checking');setRetry(i=>i+1)}}>Check this device again</button>}</>}
  {state==='on'&&<><small role="status">On for this device. Lock-screen alerts don’t show event or task details.</small><button type="button" disabled={busy} onClick={()=>void disable()}>Turn off phone notifications</button></>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
