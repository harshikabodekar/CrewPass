import test from 'node:test'
import assert from 'node:assert/strict'
import {issueCrewInvite,verifyCrewInvite} from '../lib/crew-invite.mjs'
import {crewOAuthRedirect,restoreCrewOAuthInvite,pastedInviteUrl} from '../lib/auth.mjs'
const event='a987f654-3210-4fed-8765-43210abcdeff',other='b987f654-3210-4fed-8765-43210abcdeff'
const key='synthetic-key-for-crew-invite-tests-only',now=Date.UTC(2026,11,28)
test('signed crew invitation is role/event bound and expires in seven days',()=>{
 const token=issueCrewInvite(event,'lead',key,now)
 assert.equal(verifyCrewInvite(token,event,'lead',key,now),true)
 for(const [link,id,role,secret,t] of [[token,other,'lead',key,now],[token,event,'coordinator',key,now],[token,event,'lead','wrong-key',now],[token+'a',event,'lead',key,now],[null,event,'lead',key,now],[token,event,'lead',key,now+7*86400000],[token.replace('lead','coordinator'),event,'coordinator',key,now]])assert.equal(verifyCrewInvite(link,id,role,secret,t),false)
 assert.throws(()=>issueCrewInvite(event,'organiser',key,now))
})
test('signed crew invite persists through root OAuth callback and is accepted only from the same app origin',()=>{
 const root='https://crew.test/',token=issueCrewInvite(event,'coordinator',key,now)
 const link=root+'?event='+event+'&join=coordinator&crewInvite='+token
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
 assert.equal(crewOAuthRedirect(link,storage,now),root)
 const restored=restoreCrewOAuthInvite(root+'?code=mock',storage,now+100).href
 assert.equal(new URL(restored).searchParams.get('crewInvite'),token)
 assert.equal(pastedInviteUrl(link,root),link)
 assert.equal(pastedInviteUrl(link.replace('crew.test','other.test'),root),null)
 assert.equal(pastedInviteUrl(root+'?event='+event+'&join=coordinator',root),null)
 const co=root+'#co-organizer='+event+'.'+'a'.repeat(43)
 assert.equal(pastedInviteUrl(co,root),co)
 assert.equal(pastedInviteUrl(root+'?event='+event+'&join=attendee',root),root+'?event='+event+'&join=attendee')
})
