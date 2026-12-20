import assert from 'node:assert/strict';
import test from 'node:test';
import {guestInviteAvailable,guestInviteSettings,newGuestToken,guestTokenHash} from '../lib/guest-invite-policy.mjs';
test('guest tokens are unique and only their digest is stored',()=>{
 const one=newGuestToken(),two=newGuestToken();
 assert.notEqual(one,two);
 assert.match(one,/^[A-Za-z0-9_-]{43}$/);
 assert.match(guestTokenHash(one),/^[0-9a-f]{64}$/);
 assert.notEqual(guestTokenHash(one),guestTokenHash(two));
 for(const x of ['',undefined,one+'x',one.slice(1),one+';select'])assert.throws(()=>guestTokenHash(x),/unavailable/);
});
test('guest invite creation bounds expiry, title and usage',()=>{
 const now=Date.parse('2026-12-19T00:00:00Z');
 assert.deepEqual(guestInviteSettings({title:' Faculty ',hours:'2',maxUses:'8'},now),{title:'Faculty',expires_at:'2026-12-19T02:00:00.000Z',max_uses:8});
 for(const overrides of [{hours:337},{hours:0},{hours:0.5},{maxUses:0},{maxUses:501},{title:' '},{title:'x'.repeat(81)}]){
  assert.throws(()=>guestInviteSettings({title:'Faculty',hours:1,maxUses:1,...overrides},now));
 }
});
test('invite preflight refuses exhausted, expired, and revoked links',()=>{
 const now=Date.parse('2026-12-19T00:00:00Z');
 const row={uses:1,max_uses:2,expires_at:'2026-12-19T01:00:00.000Z'};
 assert.equal(guestInviteAvailable(row,now),true);
 for(const x of [null,{...row,uses:2},{...row,expires_at:new Date(now).toISOString()},{...row,revoked_at:new Date(now).toISOString()}])assert.equal(guestInviteAvailable(x,now),false);
});