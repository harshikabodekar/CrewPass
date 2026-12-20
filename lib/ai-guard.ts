import 'server-only'
import {createHash} from 'node:crypto'
import {AiError} from './ai-provider'
import {admin,demo} from './store'

type RequestKey={user:string;event?:string;action:string;input:unknown}
type Reservation={decision:'allow'|'duplicate'|'limit';retry_after_seconds:number}
const scope=(kind:string,value:string)=>createHash('sha256').update(JSON.stringify(['crewpass-ai-guard-v1',kind,value])).digest('hex')
const dedupSeconds=20
let demoRecords:Array<{actor:string;event:string|null;fingerprint:string;at:number}>=[]
const maxDemoRecords=1200

function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(item=>canonical(item)).join(',')+']'
 if(value!==null&&typeof value==='object'){
  const obj=value as Record<string,unknown>
  return '{'+Object.keys(obj).sort().filter(key=>obj[key]!==undefined).map(key=>JSON.stringify(key)+':'+canonical(obj[key])).join(',')+'}'
 }
 return JSON.stringify(value)??'null'
}

function reserveDemo(actor:string,event:string|null,fingerprint:string):Reservation{
 // Demo is fixture-only and does not spend provider credits. Keep UI safeguards, not a shared quota.
 const now=Date.now()
 demoRecords=demoRecords.filter(entry=>now-entry.at<60_000)
 let userCount=0,eventCount=0
 for(const entry of demoRecords){
  if(entry.actor===actor)userCount++
  if(entry.event===event)eventCount++
 }
 const recent=demoRecords.findLast(entry=>entry.fingerprint===fingerprint)
 if(recent&&now-recent.at<dedupSeconds*1000){
  return {decision:'duplicate',retry_after_seconds:Math.max(1,Math.ceil(dedupSeconds-(now-recent.at)/1000))}
 }
 if(userCount>=5||eventCount>=30||demoRecords.length>=maxDemoRecords)return {decision:'limit',retry_after_seconds:60}
 demoRecords.push({fingerprint,actor,event,at:now})
 return {decision:'allow',retry_after_seconds:0}
}

async function reserve(actor:string,event:string|null,fingerprint:string):Promise<Reservation>{
 if(demo)return reserveDemo(actor,event,fingerprint)
 try{
  const {data,error}=await admin().rpc('reserve_ai_request',{p_actor:actor,p_event:event,p_fingerprint:fingerprint}).abortSignal(AbortSignal.timeout(1800))
  if(error||!data||!['allow','duplicate','limit'].includes(data.decision)||
   !Number.isInteger(data.retry_after_seconds)||data.retry_after_seconds<0||data.retry_after_seconds>86400||
   (data.decision==='allow'?data.retry_after_seconds!==0:data.retry_after_seconds===0))throw Error('Invalid reservation response')
  return data as Reservation
 }catch{
  // Never send an unreserved request when PostgreSQL is down, slow, or not yet migrated.
  throw new AiError(503,'AI_GUARD_UNAVAILABLE','AI tools are temporarily unavailable. Try again in a moment.',5)
 }
}

/**
 * Pass only the actor and optional event already authorized by the API.
 * The fingerprint binds the validated operation input, actor and event; no raw inputs or model output are persisted.
 * Reservation charges two potential provider attempts, not tokens or actual spend.
 */
export async function withAiGuard<T>({user,event,action,input}:RequestKey,work:()=>Promise<T>):Promise<T>{
 if(!user||!action)throw new AiError(503,'AI_GUARD_UNAVAILABLE','AI tools are temporarily unavailable. Try again in a moment.',5)
 const actor=scope('actor',user), eventScope=event?scope('event',event):null
 const fingerprint=scope('input',canonical([actor,eventScope,action,input]))
 const verdict=await reserve(actor,eventScope,fingerprint)
 if(verdict.decision==='duplicate')throw new AiError(409,'AI_DUPLICATE','This AI request was just submitted. Wait a moment before trying again.',verdict.retry_after_seconds)
 if(verdict.decision==='limit')throw new AiError(429,'AI_RATE_LIMITED','AI request limit reached. Please try again later.',verdict.retry_after_seconds)
 return work()
}
