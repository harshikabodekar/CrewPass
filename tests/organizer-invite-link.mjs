import test from 'node:test'
import assert from 'node:assert/strict'
import {clearOrganizerInvite,organizerInviteLink,readOrganizerInvite} from '../lib/organizer-invite-link.mjs'
import {oauthReturnTo} from '../lib/auth.mjs'

const event='11111111-1111-4111-8111-111111111111'
const invite='a'.repeat(43)
const origin='https://crewpass.example.test'
function local(){
 const entries=new Map()
 return {setItem:(k,v)=>entries.set(k,v),getItem:k=>entries.get(k),removeItem:k=>entries.delete(k)}
}
test('co-organizer token uses fragment only and survives same-tab sign-in without being sent to OAuth',()=>{
 const storage=local(), link=organizerInviteLink(origin,event,invite)
 assert.equal(new URL(link).search,'')
 assert.deepEqual(readOrganizerInvite(link,storage),{pending:{event,invite},scrub:true,invalid:false})
 assert.equal(oauthReturnTo(link),origin+'/')
 assert.deepEqual(readOrganizerInvite(origin+'/?code=synthetic',storage).pending,{event,invite})
 assert.equal(readOrganizerInvite(origin+'/?event='+event+'&join=guest',storage).pending,null)
 clearOrganizerInvite(storage)
 assert.equal(readOrganizerInvite(origin+'/',storage).pending,null)
})
test('invalid replacement clears stale pending invitation',()=>{
 const storage=local()
 readOrganizerInvite(organizerInviteLink(origin,event,invite),storage)
 assert.deepEqual(readOrganizerInvite(origin+'/#co-organizer=malformed',storage),{pending:null,scrub:true,invalid:true})
 assert.equal(readOrganizerInvite(origin,storage).pending,null)
})
test('lead and coordinator links carry only their request intent through OAuth',()=>{
 for(const role of ['lead','coordinator']){
  const url=origin+'/?event='+event+'&join='+role
  assert.equal(oauthReturnTo(url+'&redirect=https://elsewhere.example.test'),url)
 }
 assert.equal(oauthReturnTo(origin+'/?event='+event+'&join=organiser'),origin+'/?event='+event)
})
