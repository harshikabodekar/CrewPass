import test from 'node:test'
import assert from 'node:assert/strict'
import {accessBlock,modeForEvent,parseRegistrationAccess} from '../lib/registration-access.mjs'
test('new and legacy organizer choices normalize exact domains',()=>{
 assert.deepEqual(parseRegistrationAccess({accessMode:'domains',domains:'STUDENTS.EXAMPLE, students.example  college.edu'}).domains,['students.example','college.edu'])
 assert.throws(()=>parseRegistrationAccess({accessMode:'domains',domains:'@college.edu'}),/without @/)
 assert.throws(()=>parseRegistrationAccess({accessMode:'domains',domains:'*.college.edu'}),/wildcards/)
 assert.deepEqual(parseRegistrationAccess({methods:['any','college'],domains:'college.edu'}).domains,[])
 assert.throws(()=>parseRegistrationAccess({accessMode:'invalid'}),/Choose/)
})
test('public page visibility cannot relax sign-up policy',()=>{
 const event={experience:{published:true,accessMode:'domains'},verification_methods:['any'],allowed_email_domains:['students.example']}
 assert.equal(modeForEvent(event),'domains')
 assert.equal(accessBlock(event,'Me@Students.Example'),'')
 assert.match(accessBlock(event,'me@students.example.org'),/approved/)
 assert.match(accessBlock(event,'me@personal.example',true),/approved/)
 event.experience.accessMode='invite'
 assert.match(accessBlock(event,'me@personal.example'),/invite-only/)
 assert.equal(accessBlock(event,'me@personal.example',true),'')
 assert.match(accessBlock(event,'not-a-mail',true),/verified/)
})
