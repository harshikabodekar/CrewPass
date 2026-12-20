
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {basename,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
const cwd=realpathSync(process.cwd()),rel=relative(realpathSync(tmpdir()),cwd)
assert.ok(rel&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-state-qa-')&&!existsSync('.git'),'Use a disposable crewpass-state-qa-* checkout only')
assert.ok(!['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'].some(f=>existsSync(f)))
const origin=new URL(process.argv[2]||'http://127.0.0.1:36512/')
assert.ok(origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&origin.port&&origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash)
const health=await fetch(new URL('/api/demo-health',origin),{redirect:'error',signal:AbortSignal.timeout(10000)})
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'))
const idPattern=/^[a-f0-9-]{36}$/
const liveness=await fetch(new URL('/api/health',origin),{headers:{'X-Request-Id':'from-test-client'},redirect:'error',signal:AbortSignal.timeout(10000)})
assert.equal(liveness.status,200);assert.deepEqual(await liveness.json(),{ok:true})
assert.match(liveness.headers.get('x-request-id'),idPattern);assert.equal(liveness.headers.get('cache-control'),'no-store')
const ids=new Set()
const event='11111111-1111-4111-8111-111111111111'
async function call(action,body={},status=200,user='demo0'){
 const r=await fetch(new URL('/api',origin),{method:'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json','X-Request-Id':'test-client-id'},body:JSON.stringify({action,event,...body}),redirect:'error',signal:AbortSignal.timeout(12000)})
 const data=await r.json(),id=r.headers.get('x-request-id')
 assert.equal(r.status,status,JSON.stringify({action,status:r.status,error:data.error,code:data.code}))
 assert.match(id,idPattern);assert.ok(!ids.has(id));ids.add(id);assert.equal(r.headers.get('cache-control'),'no-store')
 return data
}
const count=121;
for(let i=0;i<count;i+=40){
 await call('assign',{tasks:Array.from({length:Math.min(40,count-i)},(_,j)=>({title:'Synthetic paging task '+(i+j),team:'Stage',assignee:'demo0',due_at:'2099-01-01T12:00:00Z'}))})
}
import {randomUUID} from 'node:crypto'
for(let i=0;i<count;i+=10){
 await Promise.all(Array.from({length:Math.min(10,count-i)},(_,j)=>call('message',{id:'task0',body:'Synthetic paged message '+(i+j),requestId:randomUUID()})))
}
const first=await call('state')
assert.equal(first.taskCounts.total,6+count);assert.equal(first.taskCounts.mine,count);assert.equal(first.taskCounts.done,2)
for(const section of ['tasks','messages']){
 const gathered=[...first[section]];let next=first.statePage[section],pages=1;
 assert.ok(gathered.length<=100&&next,'expected a bounded first page and continuation')
 while(next){
  assert.ok(pages++<8,'cursor must advance')
  const result=await call('state_page',{section,cursor:next})
  assert.equal(result.section,section);assert.ok(result.items.length>0&&result.items.length<=100)
  assert.notEqual(result.next,next);gathered.push(...result.items);next=result.next
 }
 assert.equal(gathered.length,section==='tasks'?count+6:count)
 assert.equal(new Set(gathered.map(x=>x.id)).size,gathered.length,'no duplicate or lost records across a page boundary')
}
await call('state_page',{section:'tasks',cursor:first.statePage.messages},400)
await call('state_page',{section:'tasks',cursor:'user-typed-garbage'},400)
await call('state_page',{section:'tasks',cursor:first.statePage.tasks},403,'demo4')
const visitor=await call('state',{},200,'demo4')
assert.equal(visitor.tasks,undefined);assert.equal(visitor.messages,undefined)
console.log('PASS: health liveness, unique server request IDs/no-store, bounded task/comment state, exact dashboard counts, complete continuations, cursor validation and participant scope')
