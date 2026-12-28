
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {basename,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import sharp from 'sharp'
import {istDay} from '../lib/admission-days.mjs'
import {fixtureEventFields} from './fixture-event.mjs'

const cwd=realpathSync(process.cwd()),rel=relative(realpathSync(tmpdir()),cwd)
assert.ok(rel&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-retry-qa-')&&!existsSync('.git'),'Use a disposable crewpass-retry-qa-* copy')
assert.ok(!['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'].some(f=>existsSync(f)),'Do not copy dotenv files')
const origin=new URL(process.argv[2]||'http://127.0.0.1:36508/')
assert.ok(origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&origin.port&&origin.pathname==='/'&&!origin.username&&!origin.password&&!origin.search&&!origin.hash)
const health=await fetch(new URL('/api/demo-health',origin),{redirect:'error',signal:AbortSignal.timeout(8000)})
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'),'Only test the disposable demo copy')
async function api(user,action,body,expected=200){
 const r=await fetch(new URL('/api',origin),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(12000)})
 const x=await r.json();assert.equal(r.status,expected,JSON.stringify({action,status:r.status,error:x.error,code:x.code}));return x
}
const profile={name:'Synthetic Retry Operator',phone:'0000000000'}
const {id:event}=await api('demo0','create',{...fixtureEventFields,...profile,title:'Batch 2 Retry QA',venue:'Fictional venue',date:istDay(),startTime:'10:00',accessMode:'any',teamNames:'Gate'})
for(const [user,role] of [['demo3','gate'],['demo1','lead']]){
 await api(user,'join',{...profile,event,crewInvite:(await api('demo0','crew_invite_link',{event,role:'coordinator'})).token})
 const {member}=await api(user,'state',{event})
 await api('demo0','approve',{event,id:member.id,role,team:'Gate',designation:'Fixture '+role})
}
const image='data:image/jpeg;base64,'+(await sharp({create:{width:8,height:8,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64')
await api('demo4','register',{event,name:'Synthetic Guest',image,consent:true})
const {token,ticket}=await api('demo4','pass',{event})
assert.ok(token&&ticket.reference)
const requestId=randomUUID()
const row=()=>({event,token,requestId})
assert.equal((await api('demo3','scan',{event,token},400)).code,'invalid_request_id')
assert.equal((await api('demo4','scan',row(),403)).code,'operation_role_required')
const result=await Promise.all(Array.from({length:10},()=>api('demo3','scan',row())))
for(const x of result){assert.equal(x.result,'admitted');assert.equal(x.name,'Synthetic Guest')}
assert.equal((await api('demo3','scan',row())).result,'admitted')
assert.equal((await api('demo3','scan',{event,token,requestId:randomUUID()})).result,'duplicate')
assert.equal((await api('demo3','scan',{event,token:'not a CrewPass QR',requestId},409)).code,'retry_key_conflict')
const invalidId=randomUUID()
for(let i=0;i<2;i++)assert.equal((await api('demo3','scan',{event,token:'not a CrewPass QR',requestId:invalidId})).result,'invalid')
assert.deepEqual((await api('demo0','state',{event})).entry,{registered:1,admitted:1})
const logs=JSON.parse(await readFile('.local/demo.json','utf8')).entry_logs.filter(x=>x.event===event)
assert.deepEqual(logs.map(x=>x.result).sort(),['admitted','duplicate','invalid'])
await api('demo0','assign',{event,tasks:[{title:'Confirm check-in station',team:'Gate',assignee:'demo1',due_at:'2099-01-10T10:00:00+05:30'}]})
const {tasks}=await api('demo1','state',{event})
const task=tasks.find(x=>x.title==='Confirm check-in station').id
const body='Identical words can still be intentional.'
const msgId=randomUUID(),rec={event,id:task,body,requestId:msgId}
const comments=await Promise.all([api('demo1','message',rec),api('demo1','message',rec)])
assert.ok(comments[0].id);assert.equal(comments[0].id,comments[1].id)
assert.equal((await api('demo1','message',{...rec,body:'Different content'},409)).code,'retry_key_conflict')
const deliberate=await api('demo1','message',{...rec,requestId:randomUUID()})
assert.notEqual(deliberate.id,comments[0].id)
const after=(await api('demo1','state',{event})).messages.filter(x=>x.task===task)
assert.equal(after.length,2);assert.deepEqual(after.map(x=>x.body),[body,body])
console.log('PASS: one persisted QR result and one log across 10 retries; repeat scan is still duplicate; invalid replay logged once; comment retry saves once, intentional repeat saves again')
