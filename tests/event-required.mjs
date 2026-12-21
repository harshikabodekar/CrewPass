import test from 'node:test'
import assert from 'node:assert/strict'
import {NewEventInputError,parseExperience,parseNewEvent} from '../lib/event-experience.mjs'

const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZZsAAAAASUVORK5CYII='
const event={title:' Crew Fest ',venue:' Main Hall ',date:'2030-12-14',startTime:'09:30',description:' Meet the teams. ',logo}

test('new event requires its attendee-facing essentials and preserves the default theme and pricing',()=>{
 const result=parseNewEvent(event)
 assert.equal(result.name,'Crew Fest')
 assert.equal(result.venue,'Main Hall')
 assert.equal(result.date,event.date)
 assert.equal(result.start_time,event.startTime)
 assert.equal(result.experience.description,'Meet the teams.')
 assert.equal(result.experience.logo,logo)
 assert.equal(result.experience.pricing.mode,'free')
 assert.equal(result.experience.published,false)
})
test('missing, blank and oversized essential fields are rejected server-side',()=>{
 for(const key of Object.keys(event)){
  const omitted={...event};delete omitted[key]
  assert.throws(()=>parseNewEvent(omitted),NewEventInputError,key)
  assert.throws(()=>parseNewEvent({...event,[key]:'   '}),NewEventInputError,key)
 }
 assert.throws(()=>parseNewEvent({...event,description:'x'.repeat(1601)}),NewEventInputError)
 assert.throws(()=>parseNewEvent({...event,title:'x'.repeat(121)}),NewEventInputError)
})
test('impossible calendar dates and times and untrusted logo inputs are refused',()=>{
 for(const override of [{date:'2030-02-30'},{startTime:'24:00'},{startTime:'09:62'}])
  assert.throws(()=>parseNewEvent({...event,...override}),NewEventInputError)
 for(const invalid of ['https://example.test/logo.png','data:image/svg+xml;base64,abc','data:image/png;base64,GGGG'])
  assert.throws(()=>parseNewEvent({...event,logo:invalid}),/logo|image/i)
})
test('appearance editing remains backward compatible for events without branding',()=>{
 const legacy=parseExperience({description:'',logo:''})
 assert.equal(legacy.logo,'')
 assert.equal(legacy.description,'')
})
