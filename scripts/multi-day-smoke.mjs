import {fixtureEventFields} from './fixture-event.mjs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {istDay} from '../lib/admission-days.mjs'
const host=process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3101'
assert.ok(['localhost','127.0.0.1'].includes(new URL(host).hostname),'Run this scenario only on a disposable local demo')
const api=async(role,action,body,expected=200)=>{
 const response=await fetch(new URL('/api',host),{method:'POST',headers:{Authorization:'Bearer demo'+role,'Content-Type':'application/json'},body:JSON.stringify({action,...(action==="scan"?{requestId:crypto.randomUUID()}:{}),...body})})
 const payload=await response.json()
 assert.equal(response.status,expected,JSON.stringify(payload).slice(0,180))
 return payload
}
const today=istDay(),tomorrow=istDay(Date.now()+86_400_000)
const profiles={name:'Multi Day Tester',phone:'0000000000'}
const {id:event}=await api(0,'create',{...fixtureEventFields,...profiles,title:'Synthetic Weekend',venue:'Studio A',date:today,endDate:tomorrow,methods:['any'],teamNames:'Gate'})
await api(3,'join',{...profiles,event,crewInvite:(await api(0,'crew_invite_link',{event,role:'coordinator'})).token})
const {member}=await api(3,'state',{event})
await api(0,'approve',{event,id:member.id,role:'gate',team:'Gate',designation:'Gate'})
const image='data:image/jpeg;base64,'+(await sharp({create:{width:10,height:10,channels:3,background:'lime'}}).jpeg().toBuffer()).toString('base64')
const signUp=(role,name,admissionDay,status)=>api(role,'register',{event,name,image,consent:true,admissionDay},status)
await signUp(4,'Weekend Guest','all')
await signUp(5,'Future Day','2099-01-01',400)
await signUp(5,'Future Day',tomorrow)
const weekend=await api(4,'pass',{event}),future=await api(5,'pass',{event})
assert.deepEqual(weekend.ticket.eligible_days,[today,tomorrow])
assert.deepEqual(future.ticket.eligible_days,[tomorrow])
assert.equal(weekend.ticket.valid_until,tomorrow)
assert.equal((await api(3,'scan',{event,token:future.token})).result,'not today')
await api(4,'lookup',{event,query:'Weekend'},400)
const outcomes=await Promise.all([1,2].map(()=>api(3,'scan',{event,token:weekend.token})))
assert.deepEqual(outcomes.map(x=>x.result).sort(),['admitted','duplicate'])
const newPass=await api(4,'pass',{event})
assert.equal(newPass.token,weekend.token)
assert.equal(newPass.ticket.checked_in_today,true)
assert.equal(newPass.ticket.admitted,false)
const lookup=await api(3,'lookup',{event,query:weekend.ticket.reference.slice(-6)})
assert.deepEqual(lookup.guests,[{id:weekend.ticket.reference,name:'Weekend Guest',checked_in:true}])
console.log('Multi-day registration, future-day refusal, concurrent duplicate protection, stable QR and current-day gate lookup passed')
