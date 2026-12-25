import {fixtureEventFields} from './fixture-event.mjs'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {isAbsolute,relative,sep} from 'node:path'

// Run inside a disposable copy with its own demo server, never the working checkout.
// CREWPASS_DISPOSABLE_DEMO=1 CREWPASS_TEST_URL=http://127.0.0.1:3107 node scripts/public-event-smoke.mjs
const cwd=realpathSync(process.cwd())
const within=relative(realpathSync(tmpdir()),cwd)
assert.ok(within && within!=='..' && !within.startsWith('..'+sep) && !isAbsolute(within),'Run from a disposable checkout under the system temp directory')
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1','Enable only in an isolated demo workspace')
const url=new URL(process.env.CREWPASS_TEST_URL)
assert.ok(url.protocol==='http:' && url.hostname==='127.0.0.1' && url.port && !url.username && !url.password,'An explicit loopback demo URL is required')
const request=(path,options={})=>fetch(new URL(path,url),{...options,redirect:'error',signal:AbortSignal.timeout(30_000)})
const demo=await request('/api/demo-health')
assert.equal(demo.status,204)
const fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal(demo.headers.get('x-crewpass-demo'),fingerprint,'Test server must belong to this disposable checkout')

async function api(action,body){
 const result=await request('/api',{method:'POST',headers:{authorization:'Bearer demo0','content-type':'application/json'},body:JSON.stringify({action,...body})})
 const json=await result.json()
 assert.equal(result.status,200,JSON.stringify(json).slice(0,200))
 return json
}
const stamp=randomUUID().slice(0,8)
const fixture={...fixtureEventFields,
 name:'Test Organizer',phone:'0000000000',venue:'Test Campus',date:'2030-03-01',
 startTime:'09:30',methods:['any'],domains:'internal-'+stamp+'.example',
 description:'Public details '+stamp,teamNames:'Hidden Crew '+stamp
}
const create=async(title,extra={})=>(await api('create',{...fixture,title:title+' '+stamp,...extra})).id
const published=await create('Public festival',{published:true,publicSchedule:true,endDate:'2030-03-02'})
const mixed=await create('Mixed festival',{published:true,pricingMode:'mixed',gateway:'razorpay',amount:250,studentDomains:'students-'+stamp+'.example'})
const paid=await create('Paid festival',{published:true,pricingMode:'paid',gateway:'razorpay',amount:250})
const hidden=await create('Private festival',{publicSchedule:true})
const addSlot=(event,title,day)=>api('schedule_save',{event,title:title+' '+stamp,team:'Dance',venue:'Main Stage',starts_at:'2030-03-0'+day+'T10:00:00+05:30',ends_at:'2030-03-0'+day+'T10:30:00+05:30'})
await addSlot(published,'Second public set',2)
await addSlot(published,'First public set',1)
await addSlot(mixed,'Hidden by default',1)
await addSlot(hidden,'Hidden when unpublished',1)

async function read(id,status=200){
 const result=await request('/events/'+id)
 assert.equal(result.status,status,id)
 return result.text()
}
const html=await read(published)
assert.ok(html.includes('Public festival '+stamp) && html.includes('Public details '+stamp))
assert.ok(html.includes('First public set '+stamp) && html.includes('Second public set '+stamp))
assert.ok(html.indexOf('First public set '+stamp)<html.indexOf('Second public set '+stamp))
assert.ok(html.includes('20300301%2F20300303'),'Calendar must include the full range')
assert.ok(html.includes('Get or open my pass') && html.includes('join=attendee'))
assert.ok(!html.includes('Hidden Crew '+stamp) && !html.includes('internal-'+stamp+'.example'))
const mixedHtml=await read(mixed)
assert.ok(mixedHtml.includes('Verify student email') && mixedHtml.includes('join=attendee'))
assert.ok(!mixedHtml.includes('Hidden by default '+stamp) && !mixedHtml.includes('students-'+stamp+'.example'))
const paidHtml=await read(paid)
assert.ok(paidHtml.includes('Paid registration') && !paidHtml.includes('join=attendee'))
const hiddenHtml=await read(hidden,404)
assert.ok(!hiddenHtml.includes('Hidden when unpublished '+stamp) && !hiddenHtml.includes('Private festival '+stamp))
await read(randomUUID(),404)
await read('malformed',404)
console.log('Public event visibility, opt-in schedule, chronological order, multi-day calendar, and pricing gates passed')
