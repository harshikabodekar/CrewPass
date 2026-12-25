import test from 'node:test'
import assert from 'node:assert/strict'
import {apiQuotaCategory,reserveApiRate,ApiRateError} from '../lib/api-rate-limit.mjs'
test('separate budgets for polling, gate, heavy uploads, event creation and mutations',()=>{
 for(const [a,c] of [['state','read'],['pass','read'],['scan','gate'],['override','gate'],['register','upload'],['expense_create','upload'],['create','create'],['organizer_invite_create','create'],['message','write'],['unknown','write']])assert.equal(apiQuotaCategory(a),c)
})
test('uses authenticated actor and fixed category, never an event or client-provided quota',async()=>{
 await reserveApiRate(async args=>{assert.deepEqual(args,{p_actor:'verified-account',p_category:'gate'});return {data:{allowed:true,retry_after_seconds:0}}},'verified-account','scan')
})
test('rate limited returns 429 and trusted retry interval',async()=>{
 await assert.rejects(reserveApiRate(async()=>({data:{allowed:false,retry_after_seconds:14}}),'actor','create'),e=>e instanceof ApiRateError&&e.status===429&&e.retryAfterSeconds===14)
})
test('database errors, invalid replies and provider timeouts fail closed without raw details',async()=>{
 for(const f of [async()=>{throw Error('secret')},async()=>({error:Error('secret')}),async()=>({data:{allowed:false,retry_after_seconds:0}}),async()=>({data:{allowed:true,retry_after_seconds:2}}),async()=>({data:null})]){
  await assert.rejects(reserveApiRate(f,'actor','state'),e=>e.status===503&&e.retryAfterSeconds===5&&!e.message.includes('secret'))
 }
})

import {isJourneyAction,journeyContext} from '../lib/api-rate-limit.mjs'
test('hot journey context is restricted to four operations and fails closed on malformed data',()=>{
 assert.ok(isJourneyAction('register'));assert.ok(isJourneyAction('pass'));assert.ok(isJourneyAction('scan'));assert.ok(isJourneyAction('override'));assert.ok(!isJourneyAction('state'))
 const context={profiles:[{id:'actor'}],memberships:[],events:[{id:'event'}],registrations:[]}
 assert.equal(journeyContext({context}),context)
 assert.throws(()=>journeyContext({context:{...context,memberships:[{},{}]}}),e=>e.status===503)
 assert.throws(()=>journeyContext({context:{...context,registrations:null}}),e=>e.status===503)
})

test('manual expense entry shares write budget; photo and malformed modes still require upload quota',()=>{
 assert.equal(apiQuotaCategory('expense_create','manual'),'write')
 assert.equal(apiQuotaCategory('expense_create','photo'),'upload')
 assert.equal(apiQuotaCategory('expense_create','MANUAL'),'upload')
})
