import {setTimeout as sleep} from 'node:timers/promises'
import type {Part} from '@google/genai'

export class AiError extends Error {
 readonly status:number
 readonly code:string
 readonly retryAfterSeconds?:number
 constructor(status:number,code:string,message:string,retryAfterSeconds?:number){
  super(message);this.name='AiError';this.status=status;this.code=code;this.retryAfterSeconds=retryAfterSeconds
 }
}

export type AiUsage={inputTokens:number,outputTokens:number,totalTokens:number}
export type AiUsageCallback=(usage:AiUsage)=>void
type Operation='ask'|'plan'|'voice'|'nudge'|'theme'
const defaultDeadlineMs=4500
const themeDeadlineMs=12000
const promptBytes=8192, responseBytes=11800, audioBytes=1400000
const outputTokens:Record<Operation,number>={ask:180,nudge:200,theme:650,plan:2600,voice:2600}
const allowedStatus=new Set([429,502,503,504])

export function liveAiEnabled(operation?:string){
 if(process.env.CREWPASS_LIVE_AI_ENABLED!=='1')return false
 const scope=process.env.CREWPASS_LIVE_AI_SCOPE
 if(scope==='theme-only')return operation==='theme'||operation==='theme_draft'
 return !scope||scope==='all'
}
export function invalidDraft(){return new AiError(503,'ai_invalid_draft','The AI returned an incomplete draft. Please try a shorter request or continue manually.')}

function safeError(err:unknown):{error:AiError,retry:boolean,delay?:number}{
 const e=err as {status?:unknown,name?:unknown,code?:unknown,headers?:Headers}|null
 const status=typeof e?.status==='number'?e.status:0
 if(status===401||status===403)return {error:new AiError(401,'ai_provider_auth','AI is not configured correctly. Ask an organizer to check its settings.'),retry:false}
 if(status===429){
  const raw=e?.headers instanceof Headers?e.headers.get('retry-after'):null
  const parsed=raw===null?NaN:/^\d+$/.test(raw)?Number(raw):Math.ceil((Date.parse(raw)-Date.now())/1000)
  const wait=Number.isFinite(parsed)?Math.max(1,Math.min(120,parsed)):5
  return {error:new AiError(429,'ai_provider_limit','AI is busy right now. Wait a moment and try again.',wait),retry:!Number.isFinite(parsed),delay:240}
 }
 if(e?.name==='TimeoutError')return {error:new AiError(504,'ai_timeout','AI took too long. Try a shorter request or continue manually.'),retry:false}
 const network=err instanceof TypeError|| ['ECONNRESET','ECONNREFUSED','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','EAI_AGAIN','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET'].includes(String(e?.code||''))
 return {error:new AiError(503,'ai_unavailable','AI is unavailable right now. Please try again or continue manually.'),retry:network||allowedStatus.has(status),delay:190}
}
function tokenCount(x:unknown){return typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:0}

export async function providerJson(operation:Operation,systemInstruction:string,payload:unknown,options:{
 audio?:{mimeType:string,data:string},onUsage?:AiUsageCallback
}={}):Promise<unknown>{
 if(!liveAiEnabled(operation))throw new AiError(503,'ai_disabled','AI is turned off. You can still continue manually.')
 const apiKey=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL
 if(!apiKey||!model)throw new AiError(401,'ai_provider_auth','AI is not configured correctly. Ask an organizer to check its settings.')
 const text=JSON.stringify(payload,(_key,value)=>typeof value==='string'?value.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[email removed]').replace(/(?:\+?\d[ .()-]?){10,15}\b/g,'[phone removed]'):value)
 if(typeof text!=='string'||Buffer.byteLength(text)+Buffer.byteLength(systemInstruction)>promptBytes){
  throw new AiError(413,'ai_context_too_large','This request has too much information. Try a shorter brief.')
 }
 const parts:Part[]=[{text}]
 if(options.audio){
  const {mimeType,data}=options.audio
  if(!/^audio\/(webm|mp4|ogg|wav)$/.test(mimeType)||!data||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw new AiError(400,'ai_invalid_audio','Choose a supported audio recording.')
  if(Buffer.byteLength(data,'base64')>audioBytes)throw new AiError(413,'ai_audio_too_large','This recording is too large. Try a shorter voice note or type it.')
  parts.push({inlineData:{mimeType,data}})
 }
 // Two palette drafts can take longer on the free tier; keep all other AI operations at the 4.5 s ceiling.
 const deadlineMs=operation==='theme'?themeDeadlineMs:defaultDeadlineMs
 const controller=new AbortController()
 const start=performance.now()
 let timer:ReturnType<typeof setTimeout>|undefined
 const timeout=new AiError(504,'ai_timeout','AI took too long. Try a shorter request or continue manually.')
 const raced=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(timeout)},deadlineMs)})
 // One budget spans import, provider call, any retry/backoff and response parsing.
 const run=async()=>{
  const {GoogleGenAI}=await import('@google/genai')
  if(controller.signal.aborted)throw timeout
  // With no retryOptions, this SDK version uses one fetch and preserves HTTP status.
  const ai=new GoogleGenAI({apiKey})
  for(let attempt=1;attempt<=2;attempt++){
   let result
   if(controller.signal.aborted||performance.now()-start>=deadlineMs)throw timeout
   try{
    result=await ai.models.generateContent({
     model,contents:[{role:'user',parts}],config:{
      abortSignal:controller.signal,responseMimeType:'application/json',systemInstruction,
      maxOutputTokens:outputTokens[operation],temperature:operation==='ask'?0:0.2
     }
    })
   }catch(err){
    if(controller.signal.aborted)throw timeout
    const mapped=safeError(err)
    console.warn('crewpass.ai.provider',{operation,attempt,status:mapped.error.status,code:mapped.error.code})
    if(attempt!==1||!mapped.retry||deadlineMs-(performance.now()-start)<(mapped.delay||0)+350)throw mapped.error
    try{await sleep(mapped.delay||0,undefined,{signal:controller.signal})}catch{throw timeout}
    continue
   }
   if(controller.signal.aborted||performance.now()-start>=deadlineMs)throw timeout
   const u=result.usageMetadata
   if(u&&options.onUsage){
    const inputTokens=tokenCount(u.promptTokenCount)
    const declaredTotal=tokenCount(u.totalTokenCount)
    const outputTokens=Math.max(tokenCount(u.candidatesTokenCount)+tokenCount(u.thoughtsTokenCount),declaredTotal-inputTokens)
    options.onUsage({inputTokens,outputTokens,totalTokens:Math.max(declaredTotal,inputTokens+outputTokens)})
   }
   const output=result.text
   if(typeof output!=='string'||!output||Buffer.byteLength(output)>responseBytes)throw invalidDraft()
   let parsed:unknown
   try{parsed=JSON.parse(output)}catch{throw invalidDraft()}
   return parsed
  }
  throw new AiError(503,'ai_unavailable','AI is unavailable right now. Please try again or continue manually.')
 }
 try{return await Promise.race([run(),raced])}catch(err){
  if(err===timeout)console.warn('crewpass.ai.provider',{operation,status:timeout.status,code:timeout.code})
  if(err instanceof AiError)throw err
  console.warn('crewpass.ai.provider',{operation,status:503,code:'ai_unavailable'})
  throw new AiError(503,'ai_unavailable','AI is unavailable right now. Please try again or continue manually.')
 }finally{if(timer!==undefined)clearTimeout(timer)}
}
