import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import sharp from 'sharp'
import {fixtureEventFields} from './fixture-event.mjs'
import {istDay} from '../lib/admission-days.mjs'
const url=new URL(process.env.CREWPASS_TEST_URL??'http://127.0.0.1:37329/')
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password&&!url.search&&!url.hash)
const cwd=realpathSync(process.cwd()),hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url),{redirect:'error'})).headers.get('x-crewpass-demo'),hash)
async function api(user,action,b={},status=200){
 const r=await fetch(new URL('/api',url),{method:'POST',headers:{authorization:'Bearer demo'+user,'content-type':'application/json'},body:JSON.stringify({action,...b}),redirect:'error'})
 const result=await r.json();assert.equal(r.status,status,JSON.stringify({action,status:r.status,code:result.code}));return result
}
const profile={name:'Synthetic QA',phone:'9876543210'}
const image='data:image/jpeg;base64,'+(await sharp({create:{width:64,height:64,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64')
for(const [delta,expected] of [[1,'not today'],[0,'admitted'],[-1,'expired']]){
 const date=istDay(Date.now()+delta*86_400_000)
 const {id:event}=await api(0,'create',{...fixtureEventFields,...profile,title:'Gate date QA '+randomUUID(),venue:'QA hall',date,methods:['any'],teamNames:'Gate'})
 for(const [actor,role] of [[3,'gate'],[1,'lead']]){
  await api(actor,'join',{event,...profile,crewInvite:(await api(0,'crew_invite_link',{event,role:'coordinator'})).token})
  const {member}=await api(actor,'state',{event})
  await api(0,'approve',{event,id:member.id,role,team:'Gate',designation:role})
 }
 await api(4,'register',{...profile,event,image,consent:true})
 const pass=await api(4,'pass',{event})
 assert.equal(pass.ticket.entry_day_allowed,delta===0)
 if(delta>=0){
  assert.ok(pass.token)
  const requestId=randomUUID()
  assert.equal((await api(3,'scan',{event,token:pass.token,requestId})).result,expected)
  assert.equal((await api(3,'scan',{event,token:pass.token,requestId})).result,expected)
  assert.equal((await api(3,'scan',{event,token:pass.token,requestId:randomUUID()})).result,delta===0?'duplicate':expected)
 }
 if(delta!==0){
  assert.equal((await api(1,'override',{event,id:pass.ticket.reference,reason:'QA manual',requestId:randomUUID()})).result,expected)
  assert.equal((await api(4,'pass',{event})).ticket.admitted,false)
 }
}
console.log('Single-day future/today/past, lead override, duplicate replay and pass day status passed.')
