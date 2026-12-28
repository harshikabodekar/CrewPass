const assert=require('node:assert/strict'),{randomUUID,randomBytes}=require('node:crypto'),{readFileSync}=require('node:fs'),{createClient}=require('@supabase/supabase-js')
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1')
assert.equal(process.env.CREWPASS_LIVE_AI_ENABLED,'0')
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;assert.equal(url,'http://127.0.0.1:54321')
const origin='http://127.0.0.1:37329',opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,opts)
async function user(label){
 const email='crew-scope-'+label+'-'+randomUUID()+'@example.com',password=randomBytes(18).toString('hex')
 const u=await admin.auth.admin.createUser({email,password,email_confirm:true});assert.ok(!u.error)
 const c=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts)
 const s=await c.auth.signInWithPassword({email,password});assert.ok(!s.error)
 return {id:u.data.user.id,token:s.data.session.access_token}
}
;(async()=>{
 const ready=await fetch(origin+'/api/ready');assert.equal(ready.status,200)
 const [org,lead,coord,other]=await Promise.all(['organizer','lead','coordinator','other'].map(user))
 let event
 async function api(actor,action,b={},expected=200){
 const r=await fetch(origin+'/api',{method:'POST',headers:{Authorization:'Bearer '+actor.token,'Content-Type':'application/json'},body:JSON.stringify({action,event,...b}),signal:AbortSignal.timeout(15000)})
 const body=await r.json();assert.equal(r.status,expected,JSON.stringify({action,status:r.status,error:body.error}));return body
 }
 event=(await api(org,'create',{title:'Isolated team QA',name:'Synthetic Owner',phoneCountry:'IN',phoneLocal:'9876543210',description:'Fixture',logo:'data:image/png;base64,'+readFileSync('public/crewpass-ticket-mark.png').toString('base64'),date:'2030-01-05',startTime:'09:30',venue:'Test Hall',accessMode:'any',teamNames:'Stage, Design',requestId:randomUUID()})).id
 for(const [actor,role,team] of [[lead,'lead','Stage'],[coord,'coordinator','Stage'],[other,'coordinator','Design']]){
  await api(actor,'join',{crewInvite:(await api(org,'crew_invite_link',{role})).token,name:'Synthetic '+team,phone:'9876543210',requestedRole:role,team})
  const pending=(await api(actor,'state')).member;assert.equal(pending.status,'pending')
  await api(org,'approve',{id:pending.id,role,team,designation:role})
 }
 const due_at='2030-01-05T10:00:00Z'
 await api(org,'assign',{tasks:[{title:'Stage task',team:'Stage',assignee:coord.id,due_at},{title:'Design private task',team:'Design',assignee:other.id,due_at}]})
 const organizer=await api(org,'state'),privateTask=organizer.tasks.find(x=>x.team==='Design'),stageTask=organizer.tasks.find(x=>x.team==='Stage')
 assert.equal(organizer.tasks.length,2)
 await api(org,'message',{id:privateTask.id,body:'Private Design comment',requestId:randomUUID()})
 await api(lead,'message',{id:stageTask.id,body:'Stage update',requestId:randomUUID()})
 await api(lead,'message',{id:privateTask.id,body:'Unauthorized comment',requestId:randomUUID()},404)
 for(const actor of [lead,coord]){
  const scoped=await api(actor,'state')
  assert.deepEqual(scoped.tasks.map(x=>x.title),['Stage task']);assert.equal(scoped.visibleTaskCount,1)
  assert.ok(!scoped.directory.some(x=>x.user===other.id));assert.ok(!scoped.messages.some(x=>x.body==='Private Design comment'))
  assert.ok(scoped.eventProgress.some(x=>x.team==='Design'&&x.total===1))
 }
 assert.equal((await api(other,'state')).tasks[0].title,'Design private task')
 console.log('PASS real local Supabase Auth + PostgREST scoped task/roster/summary/comment RPCs, rejected cross-team comment, organizer retains full access')
})().catch(e=>{console.error('FAIL',e.message);process.exitCode=1})
