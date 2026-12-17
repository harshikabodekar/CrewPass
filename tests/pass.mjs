import {test} from 'node:test'
import assert from 'node:assert/strict'
import {issue,verify} from '../lib/pass.mjs'
const {token}=issue('festival','guest','secret',0)
test('short lifetime',()=>{
 assert.equal(verify(token,'festival','secret',29999).id,'guest')
 assert.equal(verify(token,'festival','secret',30000).error,'expired')
})
test('random, event-bound and signed',()=>{
 assert.notEqual(issue('festival','guest','secret',0).token,token)
 assert.equal(verify(token,'other','secret',1).error,'wrong event')
 for(const s of ['',token+'x',token.replace('guest','other')])assert.equal(verify(s,'festival','secret',1).error,'invalid')
})
