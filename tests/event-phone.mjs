import test from 'node:test'
import assert from 'node:assert/strict'
import {eventPhoneInitial,normalizeEventPhone,phoneCountries} from '../lib/event-phone.mjs'

test('dialing picker includes over 200 regions, sorted by country name',()=>{
 assert.ok(phoneCountries.length>200)
 assert.deepEqual(phoneCountries,[...phoneCountries].sort((a,b)=>a.name.localeCompare(b.name,'en')))
 assert.equal(phoneCountries.find(x=>x.code==='IN').dial,'91')
 assert.equal(phoneCountries.find(x=>x.code==='GB').dial,'44')
})
test('India requires exactly ten national digits before saving in international format',()=>{
 assert.equal(normalizeEventPhone('IN','9876543210'),'+919876543210')
 for(const x of ['987654321','09876543210','+919876543210','98765 43210','0000000000','98765432101'])
  assert.throws(()=>normalizeEventPhone('IN',x))
})
test('valid lengths vary and shared calling codes do not bypass the selected region',()=>{
 assert.equal(normalizeEventPhone('US','2025550147'),'+12025550147')
 assert.equal(normalizeEventPhone('GB','02079460000'),'+442079460000')
 assert.equal(normalizeEventPhone('SG','91234567'),'+6591234567')
 assert.throws(()=>normalizeEventPhone('CA','2025550147'))
 assert.throws(()=>normalizeEventPhone('ZZ','9876543210'))
})
test('existing international numbers prefill country and national digits',()=>{
 assert.deepEqual(eventPhoneInitial('+6591234567'),{country:'SG',local:'91234567'})
 assert.deepEqual(eventPhoneInitial('9876543210'),{country:'IN',local:'9876543210'})
})
