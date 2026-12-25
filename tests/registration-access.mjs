import test from 'node:test'
import assert from 'node:assert/strict'
import {accessBlock,modeForEvent,parseRegistrationAccess,participantIdentityBlock,participantLoginPolicy,participantLoginHint,participantLoginBlock} from '../lib/registration-access.mjs'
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
 event.allowed_email_domains=[]
 assert.match(accessBlock(event,'me@personal.example'),/invite-only/)
 assert.equal(accessBlock(event,'me@personal.example',true),'')
 assert.match(accessBlock(event,'not-a-mail',true),/verified/)
})

test('existing account cannot enter a restricted participant journey; stale policy fails closed',()=>{
 const restricted={experience:{accessMode:'any'},verification_methods:['college'],allowed_email_domains:['students.example']}
 assert.equal(modeForEvent(restricted),'domains')
 assert.match(participantIdentityBlock(restricted,'person@gmail.com',true),/approved/)
 assert.match(participantIdentityBlock(restricted,'person@students.example.evil.com',true),/approved/)
 assert.match(participantIdentityBlock(restricted,'person@students.example',false),/email code/)
 assert.equal(participantIdentityBlock(restricted,'Person@Students.Example',true),'')
 restricted.experience.accessMode='invite'
 assert.match(accessBlock(restricted,'person@gmail.com',true),/approved/)
 assert.match(accessBlock(restricted,'person@students.example',false),/invite-only/)
 assert.equal(accessBlock(restricted,'person@students.example',true),'')
 restricted.experience.accessMode='any';restricted.verification_methods=['any'];restricted.allowed_email_domains=[]
 assert.equal(participantIdentityBlock(restricted,'person@gmail.com',true),'')
})

test('participant invite shows only permitted domains and blocks wrong addresses before OTP',()=>{
 const event={experience:{accessMode:'any',description:'Private organizer details'},verification_methods:['college'],allowed_email_domains:['college.test','staff.test'],owner_id:'private'}
 const policy=participantLoginPolicy(event)
 assert.deepEqual(policy,{mode:'domains',domains:['college.test','staff.test']})
 assert.match(participantLoginHint(policy),/@college.test or @staff.test/)
 for(const address of ['personal@gmail.com','personal+crewpass@gmail.com','person@college.test.evil.com','person@sub.college.test'])assert.match(participantLoginBlock(policy,address),/@college.test/)
 assert.equal(participantLoginBlock(policy,'Person@College.Test'),'')
 assert.equal(participantLoginBlock(policy,'Person@staff.test'),'')
 assert.match(participantLoginBlock(participantLoginPolicy({experience:{accessMode:'domains'},allowed_email_domains:[]}),'person@college.test'),/must configure/)
 assert.equal(participantLoginBlock(participantLoginPolicy({experience:{accessMode:'any'},allowed_email_domains:[]}),'person@gmail.com'),'')
})