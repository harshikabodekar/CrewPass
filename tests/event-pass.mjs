import test from 'node:test'
import assert from 'node:assert/strict'
import {issueEventPass,verify} from '../lib/pass.mjs'

test('One registration gets the same QR from early booking through event day IST',()=>{
 const key='test-pass-secret-not-a-production-key'
 const date='2030-01-22'
 const first=issueEventPass('event','guest-1',key,date)
 const second=issueEventPass('event','guest-1',key,date)
 assert.deepEqual(first,second)
 assert.notEqual(first.token,issueEventPass('event','guest-2',key,date).token)
 assert.equal(first.expires,Date.parse('2030-01-23T00:00:00+05:30'))
 assert.deepEqual(verify(first.token,'event',key,Date.parse('2030-01-12T11:30:00+05:30')),{id:'guest-1'})
 assert.deepEqual(verify(first.token,'event',key,first.expires-1),{id:'guest-1'})
 assert.deepEqual(verify(first.token,'event',key,first.expires),{error:'expired'})
 assert.deepEqual(verify(first.token,'other-event',key,first.expires-1),{error:'wrong event'})
})
