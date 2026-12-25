import test from 'node:test'
import assert from 'node:assert/strict'
import {crewOAuthRedirect,restoreCrewOAuthInvite,oauthReturnTo,hasEmailOtp,revalidateRejectedSession} from '../lib/auth.mjs'

test('OAuth keeps the event invitation on the same origin, dropping unrelated inputs',()=>{
 const id='a987f654-3210-4fed-8765-43210abcdeff'
 assert.equal(oauthReturnTo('http://127.0.0.1:3100/?event='+id+'&join=crew&next=https://example.test#access_token=redacted'),'http://127.0.0.1:3100/?event='+id+'&join=crew')
 assert.equal(oauthReturnTo('https://crew.test/?event=invalid&join=attendee'),'https://crew.test/')
})

test('OAuth, passwords and absent authentication methods do not satisfy email OTP',()=>{
 for (const amr of [undefined,[],['oauth'],[{method:'oauth'}],['password'],['totp'],[{method:'oauth'},{method:'totp'}]]) assert.equal(hasEmailOtp(amr),false)
 assert.equal(hasEmailOtp(['otp']),true)
 assert.equal(hasEmailOtp([{method:'otp',timestamp:123}]),true)
})
test('a revoked current session is revalidated using the browser session, not a supplied JWT',async()=>{
 const auth={getSession:async()=>({data:{session:{access_token:'old'}}}),getUser:async(...args)=>{
  assert.deepEqual(args,[])
  return {error:{name:'AuthSessionMissingError'}}
 }}
 assert.equal(await revalidateRejectedSession(auth,'old'),'ended')
})
test('a stale response cannot revalidate a newer session or a session that has already cleared',async()=>{
 for(const session of [{access_token:'new'},null]){
  assert.equal(await revalidateRejectedSession({getSession:async()=>({data:{session}}),getUser:()=>assert.fail()},'old'),'unchanged')
 }
})
test('an auth network failure is not treated as an ended session',async()=>{
 const auth={getSession:async()=>({data:{session:{access_token:'old'}}}),getUser:async()=>({error:{name:'AuthRetryableFetchError'}})}
 assert.equal(await revalidateRejectedSession(auth,'old'),'unchanged')
})

test('installed Supabase SDK clears a revoked browser session, with no live requests',async()=>{
 const {createClient}=await import('@supabase/supabase-js')
 const persisted=new Map([['crewpass-auth-test',JSON.stringify({
  access_token:'mock-access-token',refresh_token:'mock-refresh-token',expires_at:Math.floor(Date.now()/1000)+3600,
  user:{id:'synthetic-user',email:'test@example.test'}
 })]])
 const storage={getItem:key=>persisted.get(key)??null,setItem:(key,value)=>persisted.set(key,value),removeItem:key=>persisted.delete(key)}
 let calls=0
 const supabase=createClient('https://supabase.example.test','mock-publishable-key',{
  auth:{storage,storageKey:'crewpass-auth-test',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},
  global:{fetch:async url=>{
   assert.equal(String(url),'https://supabase.example.test/auth/v1/user')
   calls++
   return new Response(JSON.stringify({code:'session_not_found',message:'Session not found'}),{
    status:403,headers:{'Content-Type':'application/json','X-Supabase-API-Version':'2024-01-01'}
   })
  }}
 })
 const {data:before}=await supabase.auth.getSession()
 assert.equal(before.session?.access_token,'mock-access-token')
 assert.equal(await revalidateRejectedSession(supabase.auth,'mock-access-token'),'ended')
 assert.equal((await supabase.auth.getSession()).data.session,null)
 assert.equal(calls,1)
})

test('crew invitation survives an exact-root PKCE callback in the same tab',()=>{
 const id='a987f654-3210-4fed-8765-43210abcdeff',root='https://crew.test/'
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
 for(const role of ['lead','coordinator','crew']){
  assert.equal(crewOAuthRedirect(root+'?event='+id+'&join='+role,storage,1000),root)
  assert.equal(restoreCrewOAuthInvite(root,storage,1100).href,root)
  assert.equal(restoreCrewOAuthInvite(root+'?code=synthetic',storage,1200).href,root+'?code=synthetic&event='+id+'&join='+role)
  assert.equal(restoreCrewOAuthInvite(root+'?code=synthetic',storage,1300).href,root+'?code=synthetic')
 }
 crewOAuthRedirect(root+'?event='+id+'&join=lead',storage,1000)
 const guest=root+'?event='+id+'&join=guest#invite=private'
 assert.equal(restoreCrewOAuthInvite(guest,storage,1200).href,guest)
 assert.equal(restoreCrewOAuthInvite(root+'?code=a',storage,1200).href,root+'?code=a')
 crewOAuthRedirect(root+'?event='+id+'&join=lead',storage,1000)
 assert.equal(restoreCrewOAuthInvite(root+'?code=a',storage,1000+16*60000).href,root+'?code=a')
 assert.equal(crewOAuthRedirect(root+'?event=invalid&join=lead',storage),root)
 const blocked={setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}}
 assert.equal(crewOAuthRedirect(root+'?event='+id+'&join=lead',blocked),root+'?event='+id+'&join=lead')
})

import {authFailureMessage} from '../lib/auth.mjs'
test('auth provider failures use safe actionable language and do not leak provider details',()=>{
 assert.match(authFailureMessage({code:'over_email_send_rate_limit',message:'secret'},'send'),/Too many/)
 assert.match(authFailureMessage({code:'email_address_not_authorized'},'send'),/contact the organizer/i)
 assert.match(authFailureMessage({code:'otp_expired'},'verify'),/expired/)
 assert.match(authFailureMessage({status:503},'google'),/temporarily unavailable/)
 assert.doesNotMatch(authFailureMessage({message:'private raw provider data'},'send'),/private raw/)
})
