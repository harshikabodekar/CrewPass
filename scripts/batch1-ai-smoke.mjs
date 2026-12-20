import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import http from 'node:http'
import {basename,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'

const cwd=realpathSync(process.cwd()),rel=relative(realpathSync(tmpdir()),cwd)
assert.ok(rel&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-ai-qa-')&&!existsSync('.git'),'Use a disposable crewpass-ai-qa-* copy without .git')
assert.ok(!['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'].some(f=>existsSync(f)),'Do not copy dotenv files')
const origin=new URL(process.argv[2]||'http://127.0.0.1:36506/')
assert.ok(origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&origin.port&&origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash)
const health=await fetch(new URL('/api/demo-health',origin),{redirect:'error',signal:AbortSignal.timeout(10000)})
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'),'Only test the disposable copy')
const event='11111111-1111-4111-8111-111111111111'
async function post(token,action,input={},eventId=event){
 const r=await fetch(new URL('/api',origin),{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify({action,event:eventId,...input}),redirect:'error',signal:AbortSignal.timeout(12000)})
 return {status:r.status,retry:r.headers.get('retry-after'),body:await r.json()}
}
const assertError=(reply,status,code)=>{assert.equal(reply.status,status,JSON.stringify(reply));assert.equal(reply.body.code,code);assert.deepEqual(Object.keys(reply.body).sort(),['code','error'])}
assertError(await post('','ask',{text:'Stage'}),401,'auth_required')
assertError(await post('demo4','ask',{text:'Stage'}),403,'ai_role_required')
assertError(await post('demo3','ask',{text:'Stage'}),403,'ai_role_required')
assertError(await post('demo2','theme_draft',{themePrompt:'Blue stage lighting'}),403,'ai_role_required')
for(const text of ['', ' \n ', 'x'.repeat(2001)])assertError(await post('demo0','ask',{text}),400,'invalid_ai_input')
assertError(await post('demo2','ask',{text:'Stage'},'not-an-event'),400,'invalid_ai_event')
assertError(await post('demo0','voice',{mime:'audio/wav',audio:'***'}),400,'invalid_audio')
const organizer=await post('demo0','ask',{text:'Who handles Stage?'})
assert.equal(organizer.status,200);assert.equal(organizer.body.sample,true);assert.match(organizer.body.answer,/sound check|green room|stage backdrop/i)
const scope=await post('demo2','ask',{text:'Who is on the Design team?',role:'organiser',tasks:[{title:'Untrusted fake task'}]})
assert.equal(scope.status,200);assert.equal(scope.body.sample,true);assert.match(scope.body.answer,/don.t have that information/i);assert.ok(!scope.body.contact)
const race=await Promise.all(Array.from({length:5},()=>post('demo1','ask',{text:'Who is on Production?'})))
assert.equal(race.filter(r=>r.status===200).length,1)
for(const duplicate of race.filter(r=>r.status!==200)){assertError(duplicate,409,'AI_DUPLICATE');assert.ok(Number(duplicate.retry)>0)}
for(let index=0;index<4;index++)assert.equal((await post('demo1','ask',{text:'Production scenario '+index})).status,200)
const limited=await post('demo1','ask',{text:'A sixth unique scenario'})
assertError(limited,429,'AI_RATE_LIMITED');assert.ok(Number(limited.retry)>0)
const draft=await post('demo7','theme_draft',{themePrompt:'Blue stage lighting',event:undefined})
assert.equal(draft.status,200);assert.equal(draft.body.sample,true)
const large=await new Promise((resolve,reject)=>{
 const req=http.request(new URL('/api',origin),{method:'POST',headers:{Authorization:'Bearer demo0','Content-Type':'application/json'}},r=>{
  let text='';r.setEncoding('utf8');r.on('data',c=>text+=c);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}))
 })
 req.on('error',reject);req.setTimeout(15000,()=>req.destroy(new Error('No response before test deadline')))
 req.write('{"action":"ask","text":"')
 for(let index=0;index<66;index++)req.write('a'.repeat(64_000))
 req.end('"}')
})
assertError(large,413,'body_too_large')
console.log('PASS: authenticated/scoped AI, invalid bodies, unknown answer, cross-team context, default demo, 5-way dedup, per-user 429, chunked 413')
