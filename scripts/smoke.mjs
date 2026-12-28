import {fixtureEventFields} from './fixture-event.mjs'
import {istDay} from '../lib/admission-days.mjs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {randomUUID} from 'node:crypto'
const api=async(role,action,data={},expect=200)=>{
 const r=await fetch(new URL('/api',process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3000'),{method:'POST',headers:{Authorization:'Bearer demo'+role,'Content-Type':'application/json'},body:JSON.stringify({action,...(action==="scan"?{requestId:crypto.randomUUID()}:{}),...data})})
 const x=await r.json()
 assert.equal(r.status,expect,JSON.stringify(x).slice(0,150))
 return x
}
const profile={name:'Test Person',phone:'0000000000'}
const {id:event}=await api(0,'create',{...fixtureEventFields,...profile,title:randomUUID(),venue:'Hall',date:istDay(),startTime:'09:30',methods:['any'],teamNames:'Gate, Stage'})
await api(3,'join',{event,...profile,crewInvite:(await api(0,'crew_invite_link',{event,role:'coordinator'})).token})
const pending=await api(3,'state',{event})
assert.ok(!pending.directory)
const grant={event,id:pending.member.id,role:'gate',team:'Gate',designation:'Scanner'}
await api(3,'approve',grant,400)
await api(0,'approve',grant)
const slot={event,title:'Fixture session',team:'Stage',venue:'Hall',starts_at:'2030-01-01T09:00:00Z',ends_at:'2030-01-01T09:30:00Z'}
await api(4,'schedule_save',{...slot,role:'organiser'},400)
await api(7,'schedule_save',{...slot,role:'organiser'},400)
await api(7,'assign',{event,role:'organiser',tasks:[{title:'Blocked',team:'Core',due_at:slot.starts_at,assignee:'demo3'}]},400)
await api(0,'schedule_save',{...slot,ends_at:slot.starts_at},400)
await api(0,'schedule_save',slot)
assert.equal((await api(0,'state',{event})).schedule.length,1)
await api(0,'assign',{event,leadOnly:true,tasks:[{title:'Wrong role',team:'Stage',due_at:slot.starts_at,assignee:'demo3'}]},400)
const image='data:image/jpeg;base64,'+(await sharp({create:{width:10,height:10,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64')
await api(4,'register',{event,image,name:'Test Guest',consent:false},400)
await api(4,'register',{event,image,name:'Test Guest',consent:true})
assert.equal((await api(4,'state',{event})).schedule[0].title,'Fixture session')
const pass=await api(4,'pass',{event}),{token}=pass
assert.equal((await api(4,'pass',{event})).token,token)
assert.equal(pass.ticket.event_date,istDay())
assert.equal(pass.ticket.event_time,'09:30')
assert.ok(Number.isFinite(Date.parse(pass.ticket.registered_at)))
await api(4,'scan',{event,token},403)
assert.equal((await api(3,'scan',{event,token:token+'x'})).result,'invalid')
const pair=await Promise.all([1,2].map(()=>api(3,'scan',{event,token})))
assert.deepEqual(pair.map(x=>x.result).sort(),['admitted','duplicate'])
const checked=await api(4,'pass',{event});assert.equal(checked.ticket.admitted,true);assert.equal(checked.token,undefined)
console.log('Stable pass, crew approval, consent, role restrictions, tampering and simultaneous scans passed')
