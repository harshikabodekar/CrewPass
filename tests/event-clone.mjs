import test from 'node:test'
import assert from 'node:assert/strict'
import {draftClonedEvent} from '../lib/event-clone.mjs'

const state={
 events:[{id:'source',name:'Old year',venue:'Lawn',date:'2030-12-30',start_time:'10:00',teams:['Core','Stage'],verification_methods:['college'],allowed_email_domains:['example.test'],
  experience:{published:true,publicSchedule:true,endDate:'2031-01-01',description:'A college fest',logo:'image',
   gateLabel:'North gate',theme:{primary:'#CC00AA',name:'Summer',other:'secret'},
   pricing:{mode:'mixed',gateway:'stripe',studentDomains:['private.test']},guests:['old attendee'],invite:'private'}}],
 memberships:[{event:'source',user:'organizer',role:'organiser',status:'approved'},{event:'source',user:'guest',role:'attendee',status:'approved'}],
 schedule_items:[
  {event:'source',title:'First set',team:'Stage',venue:'Main Stage',starts_at:'2030-12-30T04:30:00Z',ends_at:'2030-12-30T06:00:00Z',notes:'private'},
  {event:'another',title:'Other event'}],
 tasks:[{event:'source',title:'Old task'}],
 registrations:[{event:'source',user:'guest',selfie_path:'private.jpeg'}]
}
test('clone shifts schedule and span, keeps branding, resets private and free',()=>{
 let next=0
 const draft=draftClonedEvent(state,{eventId:'source',actor:'organizer',title:'New year',date:'2031-02-28'},()=>String(++next))
 assert.deepEqual(draft.event.teams,['Core','Stage'])
 assert.deepEqual(draft.event.experience,{published:false,publicSchedule:false,pricing:{mode:'free'},endDate:'2031-03-02',description:'A college fest',logo:'image',gateLabel:'North gate',theme:{primary:'#CC00AA',name:'Summer'}})
 assert.deepEqual(draft.membership,{id:'2',event:'1',user:'organizer',role:'organiser',designation:'Organiser',team:'Core',status:'approved'})
 assert.deepEqual(draft.slots,[{id:'3',event:'1',title:'First set',team:'Stage',venue:'Main Stage',starts_at:'2031-02-28T04:30:00.000Z',ends_at:'2031-02-28T06:00:00.000Z'}])
 assert.deepEqual(Object.keys(draft).sort(),['event','membership','slots'])
 assert.equal(state.events[0].experience.pricing.mode,'mixed')
})
test('non-organizers cannot clone and invalid dates are rejected',()=>{
 assert.throws(()=>draftClonedEvent(state,{eventId:'source',actor:'guest',title:'Clone',date:'2031-02-28'},()=>''),/Only the event organizer/)
 assert.throws(()=>draftClonedEvent(state,{eventId:'source',actor:'organizer',title:'Clone',date:'2031-02-30'},()=>''),/valid start date/)
})
