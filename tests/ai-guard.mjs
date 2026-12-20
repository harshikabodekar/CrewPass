import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import crypto from 'node:crypto'
import ts from 'typescript'

const source=readFileSync(new URL('../lib/ai-guard.ts',import.meta.url),'utf8')
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText

class AiError extends Error{
 constructor(status,code,message,retryAfterSeconds){super(message);Object.assign(this,{status,code,retryAfterSeconds})}
}

function harness({demo=false,lookup=async()=>({data:{decision:'allow',retry_after_seconds:0}})}={}){
 const seen=[], exported={}
 let now=Date.now()
 const admin=()=>({rpc(name,payload){seen.push({name,payload});return {abortSignal(signal){assert.ok(signal instanceof AbortSignal);return lookup()}}}})
 const resolve=name=>{
  if(name==='server-only')return {}
  if(name==='node:crypto')return crypto
  if(name==='./ai-provider')return {AiError}
  if(name==='./store')return {admin,demo}
  throw Error('Unexpected module '+name)
 }
 class Clock extends Date{static now(){return now}}
 new Function('require','exports','Date',code)(resolve,exported,Clock)
 return {...exported,seen,advance:ms=>{now+=ms}}
}
const request={user:'synthetic-user',event:'synthetic-event',action:'ask',input:{question:'fictional private prompt',task:123}}
const success=async()=>({answer:'safe fixture'})
test('AI guard hashes normalized operation and actor/event scopes; PostgreSQL receives no input text',async()=>{
 const {withAiGuard,seen}=harness()
 assert.deepEqual(await withAiGuard(request,success),{answer:'safe fixture'})
 assert.equal(seen[0].name,'reserve_ai_request')
 assert.deepEqual(Object.keys(seen[0].payload).sort(),['p_actor','p_event','p_fingerprint'])
 for(const value of Object.values(seen[0].payload))assert.match(value,/^[a-f0-9]{64}$/)
 await withAiGuard({...request,input:{task:123,question:'fictional private prompt',unused:undefined}},success)
 assert.deepEqual(seen[0],seen[1])
 await withAiGuard({...request,user:'other-synthetic-user'},success)
 assert.notEqual(seen[0].payload.p_fingerprint,seen[2].payload.p_fingerprint)
 assert.notEqual(seen[0].payload.p_actor,seen[2].payload.p_actor)
 await withAiGuard({...request,event:undefined,action:'theme_draft'},success)
 assert.equal(seen[3].payload.p_event,null)
})
test('AI guard fails closed when the quota backend is unavailable or returns a malformed response',async()=>{
 for(const lookup of [async()=>({error:{message:'internal connection detail'}}),async()=>{throw Error('internal failure')},async()=>({data:{decision:'allow',retry_after_seconds:60}})]){
  const {withAiGuard}=harness({lookup})
  await assert.rejects(withAiGuard(request,()=>assert.fail('unreserved provider call')),e=>e.status===503&&e.code==='AI_GUARD_UNAVAILABLE'&&e.retryAfterSeconds===5&&!e.message.includes('internal'))
 }
})
test('AI guard reports a recent retry and a shared rate limit without running provider work',async()=>{
 for(const [decision,status,code,retry] of [['duplicate',409,'AI_DUPLICATE',12],['limit',429,'AI_RATE_LIMITED',60]]){
  const {withAiGuard}=harness({lookup:async()=>({data:{decision,retry_after_seconds:retry}})})
  await assert.rejects(withAiGuard(request,()=>assert.fail('unreserved provider call')),e=>e.status===status&&e.code===code&&e.retryAfterSeconds===retry)
 }
})
test('AI guard demo rejects in-flight duplicates without contacting PostgreSQL and allows later distinct requests',async()=>{
 const {withAiGuard,advance,seen}=harness({demo:true})
 let finish
 const first=withAiGuard(request,()=>new Promise(resolve=>{finish=resolve}))
 await assert.rejects(withAiGuard(request,()=>assert.fail('duplicate provider call')),e=>e.code==='AI_DUPLICATE')
 await Promise.resolve()
 finish({answer:'first'})
 assert.deepEqual(await first,{answer:'first'})
 await assert.rejects(withAiGuard(request,success),e=>e.code==='AI_DUPLICATE')
 advance(21_000)
 assert.deepEqual(await withAiGuard(request,success),{answer:'safe fixture'})
 for(let n=0;n<3;n++)await withAiGuard({...request,input:'fake '+n},success)
 await assert.rejects(withAiGuard({...request,input:'fake over quota'},success),e=>e.code==='AI_RATE_LIMITED')
 assert.equal(seen.length,0)
})
