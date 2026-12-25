import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as crypto from 'node:crypto'
import {AsyncLocalStorage} from 'node:async_hooks'
import * as admission from '../lib/admission-days.mjs'
import ts from 'typescript'
const transpile=url=>ts.transpileModule(readFileSync(new URL(url,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const pages={},storeCode=transpile('../lib/store.ts')
new Function('exports',transpile('../lib/state-pages.ts'))(pages)
const uid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0')
const date=admission.istDay()
const event='fixture-event'
const task=(n,e=event)=>({id:uid(n),event:e,title:'Before',status:n%3===0?'done':'assigned',assignee:n%2===0?'demo7':'someone',private_extra:'omit'})
function harness({demo=true,rpc}={}){
 let reads=0, ino=5n,revision=20n
 let state={
  secret:'local-fixture-only-seed-value-000000000',
  events:[{id:event,date,start_time:'08:00',experience:{theme:{accent:'Before'}}}],
  schedule_items:[],profiles:[{id:'demo7'},{id:'demo3'}],
  memberships:[{event,user:'demo3',status:'approved',role:'gate'}],
  tasks:[{...task(0),id:'task0'},...Array.from({length:1250},(_,i)=>task(i+1)),task(1251,'other')],
  messages:[
   ...Array.from({length:108},(_,i)=>({id:uid(i+1),event,task:uid(1),author:'demo7',body:'Fixture',request_id:'omit',created_at:'2030-02-01T00:00:00.123457+00:00'})),
   {id:uid(109),event,task:uid(1),author:'demo7',body:'Older sub-millisecond',created_at:'2030-02-01T01:00:00.123456+01:00'},
   {id:uid(110),event,task:uid(1),author:'demo7',body:'Legacy missing timestamp',created_at:null},
   {id:uid(111),event:'other',task:uid(1),author:'demo7',body:'Cross event',created_at:'2030-04-01T00:00:00Z'}
  ],
  registrations:[{event,id:'reg-a'}],entry_logs:[]
 }
 const pristine=structuredClone(state)
 let current=JSON.stringify(state),temporary
 const fs={
  existsSync:()=>true,readFileSync:()=>{reads++;return current},mkdirSync:()=>{},
  statSync:()=>({dev:4n,ino,size:BigInt(current.length),mtimeNs:revision,ctimeNs:revision}),
  writeFileSync:(file,contents)=>{temporary=contents},
  renameSync:()=>{current=temporary;ino++;revision++}
 }
 const fakeStore={createClient:()=>({rpc})},resolved={}
 const fakeRequire=name=>{
  if(name==='@supabase/supabase-js')return fakeStore
  if(name==='./seed')return {seed:()=>structuredClone(pristine)}
  if(name==='./state-pages')return pages
  if(name==='./team-progress'){const teams={};new Function('exports',ts.transpileModule(readFileSync(new URL('../lib/team-progress.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(teams);return teams}
  if(name==='./admission-days.mjs')return admission
  if(name==='node:crypto')return crypto
  if(name==='node:async_hooks')return {AsyncLocalStorage}
  if(name==='node:fs')return fs
  throw Error('Unexpected module '+name)
 }
 new Function('require','exports','process',storeCode)(fakeRequire,resolved,{env:{NODE_ENV:demo?'development':'production'}})
 return {...resolved,reads:()=>reads,current:()=>JSON.parse(current),externalReplace:update=>{
  state=JSON.parse(current);update(state);current=JSON.stringify(state);ino++
 }}
}

test('task pages remain bounded past 1000 rows, with no duplicates or cross-event data; counts are exact',async()=>{
 const {stateRowsPage,stateTaskCounts}=harness()
 let ids=[],next
 do{
  const page=await stateRowsPage('tasks',event,next)
  assert.ok(page.items.length<=100)
  assert.ok(page.items.every(row=>row.event===event&&row.private_extra===undefined))
  ids.push(...page.items.map(row=>row.id));next=page.next??undefined
 }while(next)
 assert.equal(ids.length,1251);assert.equal(new Set(ids).size,1251)
 assert.ok(ids.includes('task0'))
 assert.deepEqual(await stateTaskCounts(event,'demo7'),{total:1251,done:417,mine:626})
 assert.deepEqual(await stateTaskCounts('other','demo7'),{total:1,done:1,mine:0})
})

test('message pagination is newest-first with timestamp ties, microseconds and nullable legacy timestamps',async()=>{
 const {stateRowsPage}=harness()
 const first=await stateRowsPage('messages',event)
 assert.equal(first.items.length,100)
 assert.equal(first.items[0].id,uid(108));assert.equal(first.items.at(-1).id,uid(9))
 assert.ok(first.items.every(m=>m.event===event&&m.request_id===undefined))
 const rest=await stateRowsPage('messages',event,first.next)
 assert.deepEqual(rest.items.map(m=>m.id),[...Array.from({length:8},(_,i)=>uid(8-i)),uid(109),uid(110)])
 assert.equal(rest.next,null)
})

test('invalid and cross-section or cross-event cursors are rejected; hosted cursors preserve raw timestamp text',async()=>{
 const {stateRowsPage,InvalidStateCursor}=harness()
 const page=await stateRowsPage('tasks',event)
 for(const value of ['', 'not a cursor', 'x'.repeat(769),page.next+'=',pages.writeStateCursor('messages',event,uid(1),'2030-02-31T00:00:00Z')]){
  await assert.rejects(stateRowsPage('messages',event,value),InvalidStateCursor)
 }
 await assert.rejects(stateRowsPage('tasks','other',page.next),InvalidStateCursor)
 const called=[]
 const live=harness({demo:false,rpc:async(name,args)=>{called.push([name,args]);return {data:name==='state_task_counts'?{total:1001,done:50,mine:76}:[]}}})
 const stamp='2030-02-01T01:00:00.123456+01:00'
 await live.stateRowsPage('messages',event,pages.writeStateCursor('messages',event,uid(1),stamp))
 assert.deepEqual(called[0],['state_messages_page',{p_event:event,p_before_created:stamp,p_before_id:uid(1)}])
 assert.deepEqual(await live.stateTaskCounts(event,'user'),{total:1001,done:50,mine:76})
})

test('cache survives read-only bursts, does not leak mutable rows and detects an external same-size replacement',async()=>{
 const h=harness()
 await Promise.all(Array.from({length:50},()=>h.withRequestStore(()=>h.stateRowsPage('tasks',event))))
 assert.equal(h.reads(),1)
 await h.withRequestStore(async()=>{
  const [e]=await h.rows('events',{id:event});e.experience.theme.accent='Edited in memory'
  assert.equal((await h.rows('events',{id:event}))[0].experience.theme.accent,'Before')
  // This request retains its own consistent snapshot until it ends.
  h.externalReplace(d=>{d.events[0].experience.theme.accent='Update';d.tasks[1].title='Update'})
  assert.equal((await h.rows('events',{id:event}))[0].experience.theme.accent,'Before')
 })
 assert.equal((await h.rows('events',{id:event}))[0].experience.theme.accent,'Update')
 assert.equal((await h.stateRowsPage('tasks',event)).items[0].title,'Update')
 assert.equal(h.reads(),2)
})

test('insert, update, and admission read disk independently and invalidate the shared snapshot',async()=>{
 const h=harness()
 let entered,unblock
 const began=new Promise(resolve=>{entered=resolve})
 const resumed=new Promise(resolve=>{unblock=resolve})
 const earlier=h.withRequestStore(async()=>{
  const [before]=await h.rows('tasks',{id:uid(1)})
  assert.equal(before.title,'Before')
  entered()
  await resumed
  assert.equal((await h.rows('tasks',{id:uid(1)}))[0].title,'Before')
  assert.equal((await h.rows('registrations',{event}))[0].admitted_at,undefined)
 })
 await began
 assert.equal(h.reads(),1)
 h.externalReplace(d=>{d.tasks[1].title='Update';d.tasks[1].description='from external'})
 try{
  await h.withRequestStore(async()=>{
   const id=await h.insert('tasks',[{event,title:'Inserted',status:'assigned'}])
   assert.equal(h.current().tasks.find(t=>t.id===uid(1)).description,'from external')
   assert.equal((await h.rows('tasks',{id}))[0].title,'Inserted')
   await h.update('tasks',{id,event},{title:'After'})
   assert.equal((await h.rows('tasks',{id}))[0].title,'After')
   await h.admit(event,'reg-a','demo3',null)
   assert.ok((await h.rows('registrations',{event}))[0].admitted_at)
  })
 }finally{unblock()}
 await earlier
 assert.ok((await h.rows('registrations',{event}))[0].admitted_at)
 assert.equal((await h.rows('tasks',{id:uid(1)}))[0].title,'Update')
})
