import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import ts from 'typescript'
import sharp from 'sharp'
import * as request from '../lib/ai-request.mjs'
import * as policy from '../lib/registration-access.mjs'
import * as experience from '../lib/event-experience.mjs'
import * as rate from '../lib/api-rate-limit.mjs'
import * as auth from '../lib/auth.mjs'
import * as days from '../lib/admission-days.mjs'
import * as selfie from '../lib/selfie.mjs'
import * as observability from '../lib/request-observability.mjs'
const require=createRequire(import.meta.url)
const user='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const event='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const jpeg='data:image/jpeg;base64,'+(await sharp({create:{width:20,height:20,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64')
function load(path,imports){
 const src=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const mod={exports:{}};new Function('require','module','exports',src)(name=>Object.hasOwn(imports,name)?imports[name]:name.startsWith('node:')?require(name):{},mod,mod.exports);return mod.exports
}
const serverAuth=load('../lib/server-auth.ts',{'./ai-request.mjs':request})
function setup(email,method,accessMode='domains'){
 const cfg={id:event,name:'Restricted synthetic event',date:'2030-01-02',venue:'Hall',teams:['Core'],verification_methods:['college'],allowed_email_domains:['college.test'],experience:{accessMode}}
 const writes=[],reg=[]
 const rows=async(table,filter={})=>({events:[cfg],profiles:[],memberships:reg.length?[{event,user,status:'approved',role:'attendee'}]:[],registrations:reg,schedule_items:[{event,title:'Private schedule'}]}[table]||[]).filter(row=>Object.entries(filter).every(([k,v])=>row[k]===v))
 const store={demo:false,RetryConflict:class extends Error{},InvalidStateCursor:class extends Error{},rows,withRequestStore:fn=>fn(),insert:async(table,data)=>writes.push({table,data}),update:async()=>writes.push({table:'update'}),admin:()=>({
  auth:{getUser:async()=>({data:{user:{id:user,email,email_confirmed_at:'now'}}}),getClaims:async()=>({data:{claims:{sub:user,amr:[{method}]}}})},
  rpc:(name,args)=>({abortSignal:async()=>({data:{allowed:true,retry_after_seconds:0,...(name==='reserve_crew_journey_request'?{context:{profiles:[],memberships:await rows('memberships',{event,user}),events:[cfg],registrations:reg}}:{})}})}),
  storage:{from:()=>({upload:async(path,bytes)=>{writes.push({table:'storage',path,size:bytes.length});return {error:null}}})}
 })}
 const {POST}=load('../app/api/route.ts',{
  '../../lib/store':store,'../../lib/ai-request.mjs':request,'../../lib/registration-access.mjs':policy,'../../lib/event-experience.mjs':experience,'../../lib/api-rate-limit.mjs':rate,'../../lib/server-auth':serverAuth,'../../lib/auth.mjs':auth,'../../lib/admission-days.mjs':days,'../../lib/selfie.mjs':selfie,'../../lib/request-observability.mjs':observability,
  '../../lib/ai-provider':{AiError:class extends Error{},liveAiEnabled:()=>false},'../../lib/team-progress':{teamList:x=>[...new Set(x)],sameTeam:(a,b)=>a===b},'../../lib/workshop':{myWorkshops:async()=>[]},'../../lib/register-attendee':{registerAttendee:async(row)=>{writes.push({table:'registration',row});reg.push({event,user,selfie_path:row.path})}}
 })
 return {writes,async call(action,body={}){const res=await POST(new Request('http://localhost/api',{method:'POST',headers:{authorization:'Bearer synthetic-token','content-type':'application/json'},body:JSON.stringify({action,event,...body})}));return {status:res.status,body:await res.json()}}}
}
const data={image:jpeg,consent:true,name:'QA Attendee'}
test('verified wrong-domain account is denied before selfie, membership, or pass; forging payload cannot help',async()=>{
 for(const mode of ['domains','any']){
  const x=setup('account@personal.test','otp',mode)
  const state=await x.call('state');assert.equal(state.status,200);assert.match(state.body.participantGate,/approved/);assert.equal(state.body.registered,false);assert.deepEqual(state.body.schedule,[]);assert.deepEqual(state.body.updates,[])
  const r=await x.call('register',{...data,email:'fake@college.test',accessMode:'any',invite:'forged'})
  assert.equal(r.status,403);assert.equal(r.body.code,'participant_access_denied');assert.deepEqual(x.writes,[])
  assert.equal((await x.call('pass')).status,400)
 }
})
test('verified allowed-domain Google session requires OTP before accessing registration',async()=>{
 const x=setup('account@college.test','oauth')
 const state=await x.call('state');assert.equal(state.status,200);assert.match(state.body.participantGate,/email code/)
 const r=await x.call('register',data);assert.equal(r.status,400);assert.match(r.body.error,/email code/);assert.deepEqual(x.writes,[])
})
test('correct verified domain and email code can register, using verified identity not form email',async()=>{
 const x=setup('account@college.test','otp')
 const state=await x.call('state');assert.equal(state.status,200);assert.equal(state.body.participantGate,'')
 const r=await x.call('register',{...data,email:'evil@personal.test'});assert.equal(r.status,200,JSON.stringify(r.body))
 assert.deepEqual(x.writes.map(w=>w.table),['profiles','storage','registration'])
 assert.equal(x.writes[0].data[0].email,'account@college.test')
})
