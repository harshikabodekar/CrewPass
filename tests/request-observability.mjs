import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInThisContext} from 'node:vm'
import test from 'node:test'
import ts from 'typescript'
import * as observability from '../lib/request-observability.mjs'

const {requestTrace,REQUEST_ID_HEADER}=observability
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
function observed(options={}){
 const lines=[]
 const trace=requestTrace({now:(()=>{const values=[10,35.5];return ()=>values.shift()})(),random:()=>.12,
  write:(line,failed)=>lines.push({entry:JSON.parse(line),failed}),...options})
 return {trace,lines}
}

test('request trace generates a new UUID, records rounded duration, and finishes once',()=>{
 const {trace,lines}=observed({sampleRate:1})
 assert.match(trace.id,uuid)
 assert.notEqual(trace.id,requestTrace().id)
 trace.finish({status:200,action:'state'})
 trace.finish({status:500,action:'message'})
 assert.deepEqual(lines,[{
  entry:{event:'crewpass.request',requestId:trace.id,status:200,action:'state',elapsedMs:26},failed:false,
 }])
})

test('errors always log sanitized values without tokens, user fields, raw URL or diagnostics',()=>{
 const {trace,lines}=observed({sampleRate:0,random:()=>{throw Error('errors must not draw a sample')}})
 const fixture='fixture@example.invalid\n/full/url?apiKey=FAKE_KEY'
 trace.finish({status:429,action:fixture,code:fixture,url:fixture,token:fixture,body:fixture,error:Error(fixture)})
 assert.deepEqual(lines,[{
  entry:{event:'crewpass.request',requestId:trace.id,status:429,action:'unknown',elapsedMs:26,code:'request_failed'},failed:true,
 }])
 assert.equal(JSON.stringify(lines).includes(fixture),false)
 const other=observed({sampleRate:0})
 other.trace.finish({status:429,action:'ask',code:'AI_RATE_LIMITED'})
 assert.deepEqual(other.lines[0]?.entry?.code,'AI_RATE_LIMITED')
 assert.deepEqual(other.lines[0]?.entry?.action,'ask')
})

test('success samples predictably and invalid status falls back to 500',()=>{
 const out=observed({sampleRate:.1})
 out.trace.finish({status:200,action:'pass'})
 assert.equal(out.lines.length,0)
 const kept=observed({sampleRate:.2})
 kept.trace.finish({status:204,action:'health',code:'internal_error'})
 assert.deepEqual(kept.lines[0].entry,{event:'crewpass.request',requestId:kept.trace.id,status:204,action:'health',elapsedMs:26})
 const bad=observed({sampleRate:0})
 bad.trace.finish({status:987,action:'state',code:'internal_error'})
 assert.equal(bad.lines[0].entry.status,500)
 assert.equal(bad.lines[0].entry.code,'internal_error')
 const wrongType=observed({sampleRate:0})
 wrongType.trace.finish({status:'200'})
 assert.equal(wrongType.lines[0].entry.status,500)
})

test('request success sampling can be disabled through the server environment',t=>{
 const variable='CREWPASS_REQUEST_LOG_SAMPLE_RATE',previous=process.env[variable]
 process.env[variable]='0'
 t.after(()=>{if(previous===undefined)delete process.env[variable];else process.env[variable]=previous})
 const out=observed({random:()=>0})
 out.trace.finish({status:200,action:'health'})
 assert.equal(out.lines.length,0)
})

test('a logger failure must not alter or crash the route',()=>{
 const out=requestTrace({sampleRate:1,write:()=>{throw Error('broken test sink')}})
 assert.doesNotThrow(()=>out.finish({status:500,action:'ask',code:'ai_timeout'}))
})

test('health route has no app dependencies, never echoes a supplied request ID, and is not cached',async()=>{
 const src=readFileSync(new URL('../app/api/health/route.ts',import.meta.url),'utf8')
 const {outputText}=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}})
 const mod={exports:{}},lines=[]
 const require=name=>{
  assert.equal(name,'../../../lib/request-observability.mjs')
  return {...observability,requestTrace:()=>requestTrace({sampleRate:1,write:(line)=>lines.push(JSON.parse(line))})}
 }
 runInThisContext('(function (require,module,exports){'+outputText+'})',{filename:'health/route.ts'})(require,mod,mod.exports)
 const {GET,dynamic}=mod.exports
 assert.equal(dynamic,'force-dynamic')
 const marker='not-a-trusted-request-id'
 const first=GET(new Request('http://localhost/api/health',{headers:{[REQUEST_ID_HEADER]:marker}}))
 const second=GET()
 assert.equal(first.status,200)
 assert.deepEqual(await first.json(),{ok:true})
 assert.equal(first.headers.get('cache-control'),'no-store')
 const id=first.headers.get(REQUEST_ID_HEADER)
 assert.match(id,uuid);assert.notEqual(id,marker);assert.notEqual(id,second.headers.get(REQUEST_ID_HEADER))
 assert.equal(lines[0].requestId,id)
 assert.equal(lines[0].action,'health')
})
