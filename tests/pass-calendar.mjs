import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ticketCalendar} from '../lib/pass-calendar.mjs'
test('calendar RSVP converts IST to UTC and never puts the ticket QR/token into the calendar',()=>{
 const data=ticketCalendar({reference:'fixture',event_name:'Drama, dance\r\nBEGIN:BAD',venue:'Hall; stage',event_date:'2027-02-01',event_time:'10:00:00',token:'secret'})
 assert.match(data,/DTSTART:20270201T043000Z/)
 assert.ok(data.includes('SUMMARY:Drama\\, dance\\nBEGIN:BAD'))
 assert.ok(data.includes('LOCATION:Hall\\; stage'))
 assert.ok(!data.includes('secret'))
})
test('multi-day calendar uses exclusive end or the sole selected day',()=>{
 const ticket={reference:'fixture',event_name:'Fest',event_date:'2027-02-01',event_time:'10:00'}
 assert.match(ticketCalendar({...ticket,eligible_days:['2027-02-01','2027-02-02']}),/DTEND;VALUE=DATE:20270203/)
 const single=ticketCalendar({...ticket,eligible_days:['2027-02-02']})
 assert.match(single,/DTSTART;VALUE=DATE:20270202/)
 assert.match(single,/DTEND;VALUE=DATE:20270203/)
})
