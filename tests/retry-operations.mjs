import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as crypto from 'node:crypto'
import {AsyncLocalStorage} from 'node:async_hooks'
import * as admissions from '../lib/admission-days.mjs'
import ts from 'typescript'
const source=readFileSync(new URL('../lib/store.ts',import.meta.url),'utf8')
const pages={};new Function('exports',ts.transpileModule(readFileSync(new URL('../lib/state-pages.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(pages)
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText

function harness({demo=true,rpc=async()=>({error:new Error('fixture internal error')}),eventDay=admissions.istDay()}={}){
 const auth='demo3', lead='demo1', member='demo7'
 const today=admissions.istDay()
 const existing={
  events:[{id:'event-a',date:eventDay,start_time:'08:00'},{id:'event-b',date:today,start_time:'08:00',experience:{endDate:nextDay(today)}}],
  profiles:[{id:auth},{id:lead},{id:member}],memberships:[
   {event:'event-a',user:auth,role:'gate',status:'approved'},{event:'event-a',user:lead,role:'lead',status:'approved'},
   {event:'event-a',user:member,role:'coordinator',status:'approved'},{event:'event-b',user:auth,role:'gate',status:'approved'}
  ],
  registrations:[{event:'event-a',id:'reg-a'},{event:'event-a',id:'reg-c'},{event:'event-b',id:'reg-b'}],
  tasks:[{event:'event-a',id:'task-a'},{event:'event-a',id:'task-c'}],
  schedule_items:[],registration_admissions:[],entry_logs:[],messages:[{id:'previous',event:'event-a',task:'task-a',author:member,body:'Legacy comment'}],
 }
 const files=new Map([['.local/demo.json',JSON.stringify(existing)]]),writes=[]
 const fakeFs={
  existsSync:file=>files.has(file),readFileSync:file=>files.get(file),mkdirSync:()=>{},
  writeFileSync:(f,s)=>files.set(f,s),renameSync:(from,to)=>{writes.push(to);files.set(to,files.get(from));files.delete(from)}
 }
 const providerStore={createClient(){return {rpc}}}
 const resolve=name=>{
  if(name==='@supabase/supabase-js')return providerStore
  if(name==='./state-pages')return pages
  if(name==='./team-progress'){const teams={};new Function('exports',ts.transpileModule(readFileSync(new URL('../lib/team-progress.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(teams);return teams}
  if(name==='./seed')return {seed:()=>structuredClone(existing)}
  if(name==='./admission-days.mjs')return admissions
  if(name==='node:crypto')return crypto
  if(name==='node:async_hooks')return {AsyncLocalStorage}
  if(name==='node:fs')return fakeFs
  throw Error('Unexpected module '+name)
 }
 const api={}
 new Function('require','exports','process',code)(resolve,api,{env:{NODE_ENV:demo?'development':'production'}})
 return {...api,writes,stored:()=>JSON.parse(files.get('.local/demo.json'))}
}
function nextDay(d){return new Date(Date.parse(d+'T00:00:00Z')+86_400_000).toISOString().slice(0,10)}
const gate={event:'event-a',actor:'demo3',attemptId:'same-scan',fingerprint:'a'.repeat(64),registration:'reg-a',note:null,multiDay:false}

test('retryable gate writes one durable mutation and identical in-flight callers replay even after expiry',async()=>{
 const {gateAttempt,stored,writes,RetryConflict}=harness()
 const [a,b]=await Promise.all([gateAttempt(gate),gateAttempt(gate)])
 assert.deepEqual(a,{result:'admitted',registration:'reg-a'})
 assert.deepEqual(b,a)
 assert.equal(writes.length,1)
 assert.equal(stored().entry_logs.length,1)
 assert.equal(stored().gate_attempts.length,1)
 assert.deepEqual(await gateAttempt({...gate,registration:null,invalidResult:'expired',multiDay:true}),a)
 await assert.rejects(gateAttempt({...gate,fingerprint:'b'.repeat(64)}),RetryConflict)
 assert.equal(writes.length,1)
 assert.deepEqual(await gateAttempt({...gate,attemptId:'fresh-scan'}),{result:'duplicate',registration:'reg-a'})
 assert.equal(stored().entry_logs.length,2)
})
test('retryable gate also scopes invalid scans and normal override reasons',async()=>{
 const {gateAttempt,stored}=harness()
 const i={...gate,registration:null,invalidResult:'invalid'}
 assert.deepEqual(await gateAttempt(i),{result:'invalid',registration:null})
 assert.deepEqual(await gateAttempt(i),{result:'invalid',registration:null})
 const invalid=stored().entry_logs
 assert.deepEqual(invalid.map(({registration,result,reason})=>({registration,result,reason})),[{registration:null,result:'invalid',reason:null}])
 assert.equal(JSON.stringify(stored().gate_attempts).includes('token'),false)
 const manual={...gate,actor:'demo1',note:'Lead verified attendee'}
 assert.equal((await gateAttempt(manual)).result,'override')
 assert.equal((await gateAttempt(manual)).result,'override')
 assert.equal(stored().entry_logs.filter(x=>x.reason===manual.note).length,1)
})
test('retryable gate retains the one-admission-per-IST-day behavior for multi-day events',async()=>{
 const {gateAttempt,stored}=harness()
 const multi={...gate,event:'event-b',registration:'reg-b',multiDay:true}
 assert.equal((await gateAttempt(multi)).result,'admitted')
 assert.equal((await gateAttempt(multi)).result,'admitted')
 assert.equal((await gateAttempt({...multi,attemptId:'other scan'})).result,'duplicate')
 assert.equal(stored().registration_admissions.length,1)
 assert.equal(stored().entry_logs.length,2)
})
test('retryable comment writes once, rejects changed content, keeps an intentional repeat and legacy history',async()=>{
 const {saveTaskComment,stored,writes,RetryConflict}=harness()
 const input={event:'event-a',task:'task-a',author:'demo7',body:'Synthetic update',requestId:'same-comment'}
 const [a,b]=await Promise.all([saveTaskComment(input),saveTaskComment(input)])
 assert.deepEqual(a,b)
 assert.equal(writes.length,1)
 await assert.rejects(saveTaskComment({...input,body:'Different update'}),RetryConflict)
 await assert.rejects(saveTaskComment({...input,task:'task-c'}),RetryConflict)
 assert.notEqual((await saveTaskComment({...input,requestId:'intentional repeat'})).id,a.id)
 assert.equal(stored().messages.length,3)
 assert.equal(stored().messages[0].id,'previous')
})
test('a missing hosted RPC fails closed without a legacy mutation or raw backend text',async()=>{
 const {gateAttempt,saveTaskComment,writes}=harness({demo:false})
 await assert.rejects(gateAttempt(gate),/^Error: Gate unavailable\. Retry the same attempt\.$/)
 await assert.rejects(saveTaskComment({event:'ev',task:'task',author:'user',body:'text',requestId:'same'}),/^Error: Comment could not be saved\. Retry the same comment\.$/)
 assert.equal(writes.length,0)
})

test('single-day gate and lead override cannot admit before or after the IST event day',async()=>{
 const today=admissions.istDay()
 const before=nextDay(today)
 const past=new Date(Date.parse(today+'T00:00:00Z')-86_400_000).toISOString().slice(0,10)
 for(const [eventDay,verdict] of [[before,'not today'],[past,'expired']]){
  const {gateAttempt,stored}=harness({eventDay})
  assert.equal((await gateAttempt(gate)).result,verdict)
  assert.equal((await gateAttempt({...gate,actor:'demo1',note:'Manual check',attemptId:'manual'})).result,verdict)
  assert.equal(stored().registrations.find(r=>r.id==='reg-a').admitted_at,undefined)
  assert.equal(stored().entry_logs.length,2)
 }
 const {gateAttempt}=harness({eventDay:today})
 assert.equal((await gateAttempt(gate)).result,'admitted')
 assert.equal((await gateAttempt({...gate,attemptId:'new'})).result,'duplicate')
})
