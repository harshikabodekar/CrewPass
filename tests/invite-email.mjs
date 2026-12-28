import test from 'node:test'
import assert from 'node:assert/strict'
import {inviteMailDraft,inviteMailto,inviteGmailDraft} from '../lib/invite-email.mjs'
const link='https://crewpass.test/?event=a&join=guest#invite=private_token'
test('mail draft preserves the full private invite fragment and editable fields',()=>{
 const uri=inviteMailto({to:'a+b@example.edu',subject:'Hello & welcome',message:'Custom\nMessage',link})
 assert.match(uri,/^mailto:a%2Bb@example.edu\?/)
 const query=new URL(uri).searchParams
 assert.equal(query.get('subject'),'Hello & welcome')
 assert.equal(query.get('body'),'Custom\nMessage\n\nInvite link:\n'+link)
})
test('bound organizer invitation cannot be addressed to a different recipient',()=>{
 assert.throws(()=>inviteMailto({to:'other@example.edu',boundEmail:'person@example.edu',subject:'Invite',message:'Hello',link}),/restricted/)
 assert.doesNotThrow(()=>inviteMailto({to:'PERSON@example.edu',boundEmail:'person@example.edu',subject:'Invite',message:'Hello',link}))
})
test('reject header injection and unsafe invite URLs',()=>{
 for(const to of ['a@example.edu,b@example.edu','a@example.edu\r\nBcc:test@example.edu']) assert.throws(()=>inviteMailto({to,subject:'Invite',message:'hello',link}))
 assert.throws(()=>inviteMailto({to:'a@example.edu',subject:'Invite\r\nBcc:bad',message:'Hello',link}))
 assert.throws(()=>inviteMailto({to:'a@example.edu',subject:'Invite',message:'Hello',link:'javascript:alert(1)'}))
})
test('default drafts use role and event name',()=>{
 for(const role of ['lead','coordinator','participant','co-organizer','guest'])assert.match(inviteMailDraft({eventName:'Campus Day',role,link}).message,/Campus Day/)
})

test('Gmail compose URL preserves encoded fields and applies identical validation',()=>{
 const url=new URL(inviteGmailDraft({to:'a+b@example.edu',subject:'Hello & welcome',message:'Line 1\nLine 2',link}))
 assert.equal(url.origin,'https://mail.google.com')
 assert.equal(url.searchParams.get('view'),'cm')
 assert.equal(url.searchParams.get('to'),'a+b@example.edu')
 assert.equal(url.searchParams.get('su'),'Hello & welcome')
 assert.match(url.searchParams.get('body'),/#invite=private_token$/)
 assert.throws(()=>inviteGmailDraft({to:'other@example.edu',boundEmail:'person@example.edu',subject:'Invite',message:'Hello',link}),/restricted/)
})