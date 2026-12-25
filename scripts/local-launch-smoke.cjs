const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto'),{readFileSync}=require('node:fs'),{createClient}=require('@supabase/supabase-js')
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1','Use disposable local QA only');assert.equal(process.env.CREWPASS_LIVE_AI_ENABLED,'0');const url=process.env.NEXT_PUBLIC_SUPABASE_URL;assert.equal(url,'http://127.0.0.1:54321')
const origin='http://127.0.0.1:37329',auth={auth:{persistSession:false,autoRefreshToken:false}}
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,auth)
;(async()=>{
 let h
 for(let i=0;i<45;i++){try{h=await fetch(origin+'/api/health');if(h.ok)break}catch{}await new Promise(r=>setTimeout(r,1000))}
 assert.equal(h?.status,200);assert.match(h.headers.get('x-request-id'),/^[a-f0-9-]{36}$/)
 const ready=await fetch(origin+'/api/ready');assert.equal(ready.status,200);assert.deepEqual(await ready.json(),{ok:true});assert.equal(ready.headers.get('cache-control'),'no-store')
 const html=await fetch(origin);for(const [name,expected] of [['x-frame-options','DENY'],['x-content-type-options','nosniff'],['referrer-policy','no-referrer']])assert.equal(html.headers.get(name),expected)
 assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 const email='qa-creation-release-'+Date.now()+'@example.com',password=randomBytes(18).toString('hex')
 const u=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ok(!u.error)
 const s=await createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,auth).auth.signInWithPassword({email,password});assert.ok(!s.error)
 const token=s.data.session.access_token
 async function api(action,b={},status=200,t=token){const r=await fetch(origin+'/api',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({action,...b})});const v=await r.json();assert.equal(r.status,status,JSON.stringify({action,status:r.status,error:v.error}));return v}
 await api('list',{},401,'invalid-token')
 const data={title:'Synthetic release QA '+randomUUID(),name:'Fixture Organizer',phoneCountry:'IN',phoneLocal:'9876543210',description:'Fixture',logo:'data:image/png;base64,'+readFileSync('public/crewpass-ticket-mark.png').toString('base64'),date:'2030-01-05',startTime:'09:30',venue:'Test Hall',accessMode:'any',requestId:randomUUID()}
 const result=await Promise.all(Array.from({length:8},()=>api('create',data)))
 assert.equal(new Set(result.map(x=>x.id)).size,1)
 const event=result[0].id
 assert.equal((await api('create',{...data,title:'different'},409)).code,'retry_key_conflict')
 assert.equal((await api('state',{event})).member.role,'organiser')
 await api('register',{event},400) // password-only identity still cannot register
 for(let i=0;i<55;i++)await api('expense_create',{event,mode:'manual',title:'Synthetic expense '+i,amount:'1.25',store:'QA shop',team:i<5?'Design':'Core'})
 const first=await api('expense_list',{event}),second=await api('expense_list',{event,cursor:first.next})
 assert.equal(first.totalCount,55);assert.equal(first.totalPaise,6875);assert.equal(first.entries.length,50);assert.equal(second.entries.length,5);assert.equal(second.next,null)
 assert.equal(new Set([...first.entries,...second.entries].map(x=>x.id)).size,55)
 assert.equal((await api('expense_list',{event,team:'Design'})).totalCount,5)
 console.log('PASS real local readiness, security headers, invalid token 401, atomic eight-request create, password-only rejection, expense pagination 50+5 and exact filtered totals')
})().catch(e=>{console.error('FAIL',e.message);process.exitCode=1})

