import {admin,demo,rows} from './store'
import {festivalDays,istDay} from './admission-days.mjs'
import {cleanLookup,searchDemoAttendees} from './gate-search.mjs'

export async function lookupAttendees(event:string,actor:string,query:unknown){
 const search=cleanLookup(query)
 if(demo){
  const [guests,profiles,events]=await Promise.all([rows('registrations',{event}),rows('profiles'),rows('events',{id:event})])
  if(festivalDays(events[0]?.date,events[0]?.experience?.endDate).length){
   const today=new Set((await rows('registration_admissions',{event,admission_day:istDay()})).map(a=>a.registration))
   return searchDemoAttendees(guests.map(r=>({...r,id:r.id,user:r.user,admitted_at:today.has(r.id)})),profiles,search)
  }
  return searchDemoAttendees(guests,profiles,search)
 }
 const {data,error}=await admin().rpc('lookup_gate_attendees',{event_id:event,actor_id:actor,search})
 if(error)throw Error('Attendee search is temporarily unavailable.')
 return data
}
