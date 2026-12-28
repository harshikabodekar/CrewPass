import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {readFile,writeFile} from 'node:fs/promises'
import {basename,isAbsolute,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {performance} from 'node:perf_hooks'
import sharp from 'sharp'
import {prepareZXingModule,readBarcodes,writeBarcode} from 'zxing-wasm'
import {istDay} from '../lib/admission-days.mjs'

// Intentionally limited to a sanitized throwaway copy, not the working app.
const cwd=realpathSync(process.cwd()),tmp=realpathSync(tmpdir()),rel=relative(tmp,cwd)
assert.ok(rel&&!isAbsolute(rel)&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-journey-')&&!existsSync('.git'),'Use a new crewpass-journey-* temp copy')
for(const file of ['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'])assert.ok(!existsSync(file),'Do not copy dotenv files')
const hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
const route='app/api/route.ts',label='.crewpass-journey',mode=process.argv[2]
if(mode==='prepare'){
 assert.ok(!existsSync('.local')&&!existsSync(label),'Use a fresh copy without any existing data')
 const source=await readFile(route,'utf8')
 const original="const ok=['localhost','127.0.0.1'].includes(new URL(req.url).hostname)&&/^demo[0-7]$/.test(user)"
 assert.equal(source.split(original).length,2,'The demo auth guard changed; inspect before adapting the temporary copy')
 const revised="const ok=['localhost','127.0.0.1'].includes(new URL(req.url).hostname)&&(/^demo[0-7]$/.test(user)||(process.env.CREWPASS_JOURNEY_FIXTURE==='1'&&/^journey-[0-9]{5}$/.test(user)&&['register','pass'].includes(b.action)))"
 await writeFile(route,source.replace(original,revised),'utf8')
 await writeFile(label,hash,{flag:'wx'})
 console.log('Installed the synthetic identities adapter in the temp copy only.')
}else if(mode==='run'){
 const host=new URL(process.argv[3]??'http://127.0.0.1:3114')
 const total=Number(process.argv[4]??6000),concurrency=Number(process.argv[5]??6)
 assert.ok(Number.isInteger(total)&&total>=1&&total<=6000&&Number.isInteger(concurrency)&&concurrency>=1&&concurrency<=8,'Limit: 6,000 attendees and 8 simultaneous journeys')
 assert.equal(await readFile(label,'utf8'),hash)
 assert.ok(host.protocol==='http:'&&host.hostname==='127.0.0.1'&&host.port&&host.pathname==='/'&&!host.username&&!host.password&&!host.search&&!host.hash,'Only loopback on the prepared fixture server')
 const health=await fetch(new URL('/api/demo-health',host),{redirect:'error',signal:AbortSignal.timeout(20000)})
 assert.ok(health.ok&&health.headers.get('x-crewpass-demo')===hash,'Server does not match prepared fixture')
 const wasmBinary=new Uint8Array(await readFile('public/zxing_full.wasm'))
 prepareZXingModule({overrides:{wasmBinary}})
 const image='data:image/jpeg;base64,'+(await sharp({create:{width:8,height:8,channels:3,background:'#4c8092'}}).jpeg({quality:55}).toBuffer()).toString('base64')
 const metrics={register:[],pass:[],qr:[],scan:[],journey:[],duplicate:[]}
 const apiUrl=new URL('/api',host)
 async function api(user,action,body={},track=''){
  const start=performance.now()
  const r=await fetch(apiUrl,{method:'POST',headers:{Authorization:'Bearer '+user,'Content-Type':'application/json'},body:JSON.stringify({action,...(action==="scan"?{requestId:crypto.randomUUID()}:{}),...body}),signal:AbortSignal.timeout(30000),redirect:'error'})
  const x=await r.json()
  if(track)metrics[track].push(performance.now()-start)
  assert.equal(r.status,200,JSON.stringify({action,status:r.status,error:x.error}).slice(0,160))
  return x
 }
 const profile={name:'Synthetic Event Contact',phone:'0000000000'}
 // Only the gate and organizer are seeded demo accounts. All guest records below are created over HTTP.
 const title='Disposable Journey '+new Date().toISOString()
 const {id:event}=await api('demo0','create',{...profile,title,venue:'Synthetic Test Hall',date:istDay(),methods:['any'],teamNames:'Gate'})
 const gate=['demo2','demo3','demo5']
 for(const actor of gate){
  await api(actor,'join',{event,...profile,crewInvite:(await api('demo0','crew_invite_link',{event,role:'coordinator'})).token})
  const pending=await api(actor,'state',{event})
  await api('demo0','approve',{event,id:pending.member.id,role:'gate',team:'Gate',designation:'Synthetic Gate'})
 }
 assert.deepEqual((await api('demo0','state',{event})).entry,{registered:0,admitted:0})
 const references=new Set(),tokens=new Set()
 let completed=0,duplicate=0
 const started=performance.now()
 const sampleEvery=250
 async function journey(i){
  const begin=performance.now()
  const fixture=String(i).padStart(5,'0'),user='journey-'+fixture,name='Fictional Attendee '+fixture
  await api(user,'register',{event,name,image,consent:true},'register')
  const p=await api(user,'pass',{event},'pass')
  assert.equal(p.ticket?.name,name)
  assert.equal(p.ticket?.event_name,title)
  assert.ok(p.ticket?.reference&&p.token&&!tokens.has(p.token)&&!references.has(p.ticket.reference))
  references.add(p.ticket.reference);tokens.add(p.token)
  const t=performance.now(),code=await writeBarcode(p.token,{format:'QRCode',scale:6})
  assert.ok(code.image,'Unable to render QR')
  const [decoded]=await readBarcodes(code.image,{formats:['QRCode'],maxNumberOfSymbols:1})
  assert.equal(decoded?.text,p.token)
  metrics.qr.push(performance.now()-t)
  const actor=gate[i%gate.length],scan=await api(actor,'scan',{event,token:decoded.text},'scan')
  assert.equal(scan.result,'admitted')
  assert.equal(scan.name,name)
  assert.equal(scan.image,image)
  metrics.journey.push(performance.now()-begin)
  if(i%sampleEvery===0){
   assert.equal((await api(gate[(i+1)%gate.length],'scan',{event,token:decoded.text},'duplicate')).result,'duplicate')
   duplicate++
  }
  completed++
  if(!(completed%250)||completed===total)console.log(JSON.stringify({completed,total,uniqueTokens:tokens.size,duplicatesDenied:duplicate,elapsedSeconds:Math.round((performance.now()-started)/1000)}))
 }
 let next=0
 const errors=[]
 await Promise.all(Array.from({length:concurrency},async()=>{
  while(next<total&&!errors.length){
   const index=next++
   try{await journey(index)}catch(e){errors.push({index,message:String(e.message).slice(0,160)})}
  }
 }))
 const end=performance.now()
 if(errors.length){console.log(JSON.stringify({completed,total,errors}));process.exitCode=1}
 else {
  const {entry}=await api('demo0','state',{event})
  const persisted=JSON.parse(await readFile('.local/demo.json','utf8'))
  const audit=persisted.entry_logs.filter(x=>x.event===event),registered=persisted.registrations.filter(x=>x.event===event)
  assert.deepEqual(entry,{registered:total,admitted:total})
  assert.equal(tokens.size,total);assert.equal(references.size,total)
  assert.equal(registered.length,total);assert.ok(registered.every(x=>x.admitted_at&&x.consent_at))
  assert.equal(audit.filter(x=>x.result==='admitted').length,total)
  assert.equal(audit.filter(x=>x.result==='duplicate').length,duplicate)
  assert.equal(audit.length,total+duplicate)
  function stats(values){
   const sorted=values.slice().sort((a,b)=>a-b)
   const p=x=>Number(sorted[Math.max(0,Math.ceil(x*sorted.length)-1)]?.toFixed(2))
   return {n:values.length,p50Ms:p(.5),p95Ms:p(.95),p99Ms:p(.99),maxMs:p(1)}
  }
  const ms=end-started
  console.log(JSON.stringify({mode:'local auth adapter; real app registration, QR issuance, ZXing PNG encode/decode, admission',total,concurrency,gateAccounts:gate.length,uniqueTokens:tokens.size,duplicateDenials:duplicate,verifiedAudit:audit.length,elapsedSeconds:Number((ms/1000).toFixed(2)),completedPerMinute:Number((total*60000/ms).toFixed(2)),errors:0,metrics:Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,stats(v)]))}))
 }
}else throw Error('In a clean disposable copy: node scripts/journey-load.mjs prepare; set CREWPASS_JOURNEY_FIXTURE=1 for npm run demo; then node scripts/journey-load.mjs run http://127.0.0.1:3114 6000 6')
