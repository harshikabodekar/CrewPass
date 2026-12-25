import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {fixtureEventFields} from './fixture-event.mjs'
const url=new URL(process.env.CREWPASS_TEST_URL)
assert.ok(process.env.CREWPASS_DISPOSABLE_DEMO==='1'&&url.protocol==='http:'&&url.hostname==='127.0.0.1')
const cwd=realpathSync(process.cwd()),fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url),{redirect:'error'})).headers.get('x-crewpass-demo'),fingerprint)
async function api(action,b={},expected=200){
 const r=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer demo0','Content-Type':'application/json'},body:JSON.stringify({action,...b})})
 const v=await r.json();assert.equal(r.status,expected,JSON.stringify(v));return v
}
const fields={...fixtureEventFields,name:'QA Organizer',title:'Atomic event '+randomUUID(),venue:'Test hall',date:'2030-01-02',startTime:'10:00',accessMode:'any',requestId:randomUUID()}
const results=await Promise.all(Array.from({length:8},()=>api('create',fields)))
assert.ok(results[0].id);assert.equal(new Set(results.map(v=>v.id)).size,1)
assert.equal((await api('create',{...fields,title:'Changed title'},409)).code,'retry_key_conflict')
const event=results[0].id
const list=await api('list',{event})
assert.equal(list.events.filter(e=>e.name===fields.title).length,1)
assert.ok(list.events.find(e=>e.id===event).owner)
assert.equal((await api('state',{event})).member.role,'organiser')
const second=await api('create',{...fields,requestId:randomUUID()})
assert.notEqual(second.id,event)
console.log('PASS: atomic event creation, eight concurrent replay requests, conflict, owner membership and intentional second event')

