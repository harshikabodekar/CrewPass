const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto'),{createClient}=require('@supabase/supabase-js')
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1');assert.equal(process.env.CREWPASS_LIVE_AI_ENABLED,'0')
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;assert.equal(url,'http://127.0.0.1:54321')
const origin='http://127.0.0.1:37329',opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,opts)
async function user(){const email='qa-quota-'+randomUUID()+'@example.com',password=randomBytes(18).toString('hex')
const u=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ok(!u.error)
const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts),s=await client.auth.signInWithPassword({email,password});assert.ok(!s.error)
return {id:u.data.user.id,token:s.data.session.access_token,client}}
async function api(actor,action){const r=await fetch(origin+'/api',{method:'POST',headers:{Authorization:'Bearer '+actor.token,'Content-Type':'application/json'},body:JSON.stringify({action}),signal:AbortSignal.timeout(15000)});return {status:r.status,body:await r.json(),retry:r.headers.get('retry-after')}}
;(async()=>{
 const [a,b]=await Promise.all([user(),user()])
 const direct=await a.client.rpc('reserve_crew_api_request',{p_actor:b.id,p_category:'create'});assert.ok(direct.error)
 // Avoid testing across a fixed-window boundary.
 if(new Date().getUTCSeconds()>52)await new Promise(r=>setTimeout(r,(60-new Date().getUTCSeconds())*1000+200))
 const results=await Promise.all(Array.from({length:24},()=>api(a,'create')))
 assert.equal(results.filter(r=>r.status===400).length,12)
 const denied=results.filter(r=>r.status===429);assert.equal(denied.length,12)
 for(const r of denied){assert.equal(r.body.code,'rate_limited');assert.ok(Number(r.retry)>=1&&Number(r.retry)<=60)}
 assert.equal((await api(b,'create')).status,400);assert.equal((await api(a,'list')).status,200)
 console.log('PASS 24 concurrent create attempts: exactly 12 reached validation, 12 returned HTTP 429 + Retry-After; other account/read unaffected; direct RPC forbidden')
})().catch(e=>{console.error('FAIL',e.message);process.exitCode=1})
