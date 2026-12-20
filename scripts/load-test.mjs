import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {basename,join,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {performance} from 'node:perf_hooks'
import {issueEventPass} from '../lib/pass.mjs'
import {istDay} from '../lib/admission-days.mjs'

// Loopback only, disposable tmp copy only; this never reads the regular demo's data.
const cwd=realpathSync(process.cwd()),tmp=realpathSync(tmpdir())
const relativeDir=relative(tmp,cwd)
assert.ok(relativeDir&&!relativeDir.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-load-')&&!existsSync(join(cwd,'.git')),'Use a disposable crewpass-load-* directory under the system temporary directory, not a git checkout')
for(const path of ['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local']) assert.ok(!existsSync(path),'Do not copy dotenv files')
const fixture=join(cwd,'.local','demo.json')
const title='Synthetic CrewPass Load Fixture'
const event='831fdf0a-f105-4087-a795-eb488ab0cbe0'
const size=7000
const ids=Array.from({length:size},(_,i)=>'test-registration-'+String(i).padStart(6,'0'))
const name=i=>i===6849?'Late Record 6849':'Synthetic Guest '+i
const bearer=i=>'demo'+i
const start=process.argv[2]
if(start==='seed'){
 assert.ok(!existsSync('.local'),'Seed only a fresh temporary workspace')
 const now=new Date().toISOString(),date=istDay()
 const demos=Array.from({length:8},(_,i)=>({id:bearer(i),full_name:'Synthetic Demo '+i,email:bearer(i)+'@example.test'}))
 const guests=ids.map((_,i)=>({id:'guest-'+i,full_name:name(i),email:'guest-'+i+'@example.test'}))
 const membership=(profile,role)=>({id:'m-'+profile.id,event,user:profile.id,team:role==='gate'?'Entry':'Core',role,status:'approved',designation:role})
 const data={secret:randomBytes(32).toString('hex'),events:[{id:event,name:title,venue:'Test hall',date,start_time:'10:00',verification_methods:['any'],allowed_email_domains:[],teams:['Core','Entry']}],
  registrations:ids.map((id,i)=>({id,event,user:guests[i].id,method:'any',consent_at:now,admitted_at:null,selfie_path:null})),
  profiles:[...demos,...guests],memberships:[...guests.map(p=>membership(p,'attendee')),...demos.map((p,i)=>membership(p,i===0?'organiser':i===2||i===3||i===5?'gate':i===1?'lead':'attendee'))],
  entry_logs:[],messages:[],tasks:[],schedule_items:[],expense_entries:[],team_reviews:[],coordinator_team_requests:[],registration_admissions:[],guest_invites:[],event_updates:[],workshops:[],workshop_bookings:[]}
 await mkdir(join(cwd,'.local'))
 const json=JSON.stringify(data)
 await writeFile(fixture,json,{flag:'wx'})
 console.log(JSON.stringify({seeded:size,fixtureBytes:Buffer.byteLength(json),rosterRows:data.memberships.length}))
}else if(start==='run'){
 const host=new URL(process.argv[3]??'http://127.0.0.1:3112')
 assert.ok(host.protocol==='http:'&&host.hostname==='127.0.0.1'&&host.port&&host.pathname==='/'&&!host.username&&!host.password&&!host.search&&!host.hash,'Supply only a loopback demo URL')
 const data=JSON.parse(await readFile(fixture,'utf8'))
 assert.equal(data.registrations.length,size)
 assert.equal(data.events[0]?.name,title)
 assert.equal(data.events[0]?.id,event)
 assert.equal(data.entry_logs.length,0,'Use a fresh seeded copy for a clean benchmark')
 const hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
 const health=await fetch(new URL('/api/demo-health',host),{signal:AbortSignal.timeout(20000),redirect:'error'})
 assert.ok(health.ok&&health.headers.get('x-crewpass-demo')===hash,'The loopback server does not match this disposable fixture')
 const apiUrl=new URL('/api',host)
 const pass=i=>issueEventPass(event,ids[i],data.secret,data.events[0].date).token
 const gate=i=>[2,3,5][i%3]
 const scan=(i,expected='admitted')=>({role:gate(i),action:'scan',body:{token:pass(i)},check:x=>x.result===expected})
 const late=i=>({role:gate(i),action:'lookup',body:{query:i%2?'006849':'Late Record 6849'},check:x=>x.guests?.length===1&&x.guests[0].id===ids[6849]&&x.guests[0].name==='Late Record 6849'&&Object.keys(x.guests[0]).length===3})
 const state=()=>({role:0,action:'state',body:{},check:x=>x.entry?.registered===size})
 async function invoke(item){
  const begin=performance.now()
  try{
   const r=await fetch(apiUrl,{method:'POST',headers:{Authorization:'Bearer '+bearer(item.role),'Content-Type':'application/json'},body:JSON.stringify({event,action:item.action,...(item.action==="scan"?{requestId:crypto.randomUUID()}:{}),...item.body}),signal:AbortSignal.timeout(20000),redirect:'error'})
   const x=await r.json()
   return {ms:performance.now()-begin,action:item.action,status:r.status,ok:r.ok&&item.check(x),result:x.result??null}
  }catch(e){return {ms:performance.now()-begin,action:item.action,ok:false,status:null,error:e.name}}
 }
 const checkState=await invoke(state())
 assert.ok(checkState.ok,'Unrecognized operator counter payload: '+JSON.stringify(checkState))
 assert.ok((await invoke(late(1))).ok,'Fixture lookup warmup failed')
 assert.ok((await invoke(scan(0))).ok,'Fixture scan warmup failed')
 const timings=[]
 const stats=(phase,wall,results)=>{
  const operations={}
  for(const action of new Set(results.map(x=>x.action))){
   const rows=results.filter(x=>x.action===action),sorted=rows.map(x=>x.ms).sort((a,b)=>a-b)
   const at=p=>Math.round(sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]*10)/10
   operations[action]={requests:rows.length,errors:rows.filter(x=>!x.ok).length,p50ms:at(.5),p95ms:at(.95),p99ms:at(.99),maxMs:at(1)}
  }
  const failures=results.filter(x=>!x.ok).slice(0,3)
  return {phase,wallMs:Math.round(wall),requests:results.length,requestsPerSecond:Math.round(results.length*100000/wall)/100,operations,failures}
 }
 async function measure(label,items,concurrency,burstDelay=0){
  const begin=performance.now(),out=[]
  for(let i=0;i<items.length;i+=concurrency){
   if(burstDelay&&i)await new Promise(r=>setTimeout(r,Math.max(0,begin+(i/concurrency)*burstDelay-performance.now())))
   out.push(...await Promise.all(items.slice(i,i+concurrency).map(invoke)))
  }
  const report=stats(label,performance.now()-begin,out)
  timings.push(report);console.log(JSON.stringify(report));return out
 }
 await measure('Steady arrival: 3 scans every 2s, with lookup and dashboard',Array.from({length:8},(_,b)=>[...Array.from({length:3},(_,j)=>scan(1+b*3+j)),late(b),state()]).flat(),5,2000)
 await measure('Arrival surge: 10 mixed requests at once',Array.from({length:8},(_,b)=>[...Array.from({length:7},(_,j)=>scan(101+b*7+j)),late(b),late(b+1),state()]).flat(),10)
 await measure('Peak burst: 24 mixed requests at once',Array.from({length:5},(_,b)=>[...Array.from({length:18},(_,j)=>scan(1001+b*18+j)),...Array.from({length:4},(_,j)=>late(b+j)),state(),state()]).flat(),24)
 const sharedToken=pass(6999)
 const races=await measure('Duplicate race: 24 simultaneous scans of one QR',Array.from({length:24},(_,i)=>({role:gate(i),action:'scan',body:{token:sharedToken},check:x=>x.result==='duplicate'||x.result==='admitted'})),24)
 const final=JSON.parse(await readFile(fixture,'utf8'))
 const duplicateCount=races.filter(r=>r.result==='duplicate').length,admittedCount=races.filter(r=>r.result==='admitted').length
 const end={registered:final.registrations.length,admitted:final.registrations.filter(r=>r.admitted_at).length,logs:final.entry_logs.length,sharedTokenAdmissions:admittedCount,sharedTokenDuplicates:duplicateCount}
 console.log(JSON.stringify(end))
 assert.equal(admittedCount,1)
 assert.equal(duplicateCount,23)
 assert.equal(end.admitted,172)
 assert.equal(end.logs,195)
 assert.equal(timings.flatMap(x=>Object.values(x.operations)).reduce((n,x)=>n+x.errors,0),0)
}else throw Error('Usage in a fresh isolated copy: node scripts/load-test.mjs seed, then start the loopback demo, then node scripts/load-test.mjs run http://127.0.0.1:3112')
