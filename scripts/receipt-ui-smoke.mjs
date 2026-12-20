import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {readFile,writeFile} from 'node:fs/promises'
import {basename,isAbsolute,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {prepareZXingModule,writeBarcode} from 'zxing-wasm'

const cwd=realpathSync(process.cwd()),rel=relative(realpathSync(tmpdir()),cwd)
assert.ok(rel&&!isAbsolute(rel)&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-receipts-')&&!existsSync('.git')&&!existsSync('.local'),'Use a fresh disposable CrewPass copy.')
for(const f of ['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'])assert.ok(!existsSync(f),'Do not copy env files.')
const url=new URL(process.env.CREWPASS_TEST_URL||'http://127.0.0.1:36442/')
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&!url.username&&!url.password&&!url.search&&!url.hash)
const health=await fetch(new URL('/api/demo-health',url),{redirect:'error'})
assert.equal(health.status,204)
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'))
async function api(actor,action,body={}){
 const r=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+actor,'Content-Type':'application/json'},body:JSON.stringify({action,...body})})
 const data=await r.json()
 assert.equal(r.status,200,action+': '+JSON.stringify(data))
 return data
}
const {events}=await api('demo0','list')
const event=events[0].id
const storePath='.local/demo.json'
const snapshot=()=>readFile(storePath,'utf8').then(JSON.parse)
const state=await snapshot()
const synthetic=state.memberships.find(x=>x.user==='demo6'&&x.event===event)
assert.ok(synthetic&&synthetic.status==='pending')
synthetic.role='attendee';synthetic.status='approved'
await writeFile(storePath,JSON.stringify(state))
const image='data:image/jpeg;base64,'+(await sharp({create:{width:30,height:30,channels:3,background:'#3380aa'}}).jpeg().toBuffer()).toString('base64')
await api('demo4','register',{event,name:'Synthetic Scanner Guest',consent:true,image})
await api('demo6','register',{event,name:'Synthetic Override Guest',consent:true,image})
const pass=await api('demo4','pass',{event})
prepareZXingModule({overrides:{wasmBinary:new Uint8Array(await readFile('public/zxing_full.wasm'))}})
const out=await writeBarcode(pass.token,{format:'QRCode',scale:6})
assert.ok(out.image)
const qr={name:'test-pass.png',mimeType:'image/png',buffer:Buffer.from(await out.image.arrayBuffer())}
const b=await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:1280,height:880},serviceWorkers:'block'})
 p.setDefaultTimeout(15000)
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 const requests={scan:[],override:[],message:[]}
 let droppedScanWritten=false
 const responses=[]
 await p.route('**/api',async route=>{
  let body
  try{body=route.request().postDataJSON()}catch{}
  const list=requests[body?.action]
  if(!list)return route.continue()
  list.push(body)
  const n=list.length
  if(body.action==='scan'&&n===1){
   const result=await route.fetch()
   assert.equal(result.status(),200)
   assert.equal((await result.json()).result,'admitted')
   droppedScanWritten=true
   // The server commits, but leave the browser pending until its 8.5s client timeout.
   await new Promise(r=>setTimeout(r,9000))
   return route.abort().catch(()=>{})
  }
  if(body.action==='override'&&n===1)return route.fulfill({status:503,json:{error:'Temporary check-in issue',code:'operation_unconfirmed'}})
  if(body.action==='message'&&n===1){
   const result=await route.fetch()
   assert.equal(result.status(),200)
   responses.push(await result.json())
   return route.abort('connectionreset')
  }
  if(body.action==='message'&&n===3)return route.fulfill({status:409,json:{error:'Retry key conflict',code:'retry_key_conflict'}})
  const sent=await route.fetch()
  if(body.action==='message')responses.push(await sent.json())
  return route.fulfill({response:sent})
 })
 const btn=n=>p.getByRole('button',{name:n,exact:true})
 const title=n=>p.getByRole('heading',{name:n,exact:true})
 const as=actor=>p.getByLabel('Demo role',{exact:true}).selectOption(actor)
 const nav=n=>p.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:n,exact:true}).click()
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
 await p.goto(url.href)
 await p.getByRole('radio',{name:/Organizer/}).check()
 await btn('Explore demo').click()
 await p.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test')
 await p.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!')
 await btn('Enter demo').click()
 await title('Organizer dashboard').waitFor()

 await as('demo3');await title('Gate staff dashboard').waitFor();await nav('Gate')
 const started=Date.now()
 await p.getByLabel('Or scan a QR image').setInputFiles(qr)
 await btn('Recheck').waitFor({timeout:12000})
 assert.ok(droppedScanWritten,'Lost response must happen after commit')
 assert.ok(Date.now()-started>=8000&&Date.now()-started<12000,'Bounded scanner timeout')
 assert.equal(requests.scan.length,1)
 assert.equal(await btn('Scan pass').isDisabled(),true)
 assert.equal(await p.getByLabel('Or scan a QR image').isDisabled(),true)
 assert.match(await p.locator('.gate-recheck').innerText(),/Hold the guest/)
 assert.equal(await p.locator('.gate-verdict').count(),0)
 await nav('Dashboard');await nav('Gate');await btn('Recheck').waitFor()
 await btn('Recheck').evaluate(e=>{e.click();e.click()})
 await title('Admitted').waitFor()
 assert.equal(requests.scan.length,2)
 assert.match(requests.scan[0].requestId,uuid)
 assert.deepEqual(requests.scan[1],requests.scan[0])
 const afterScan=await snapshot()
 assert.equal(afterScan.entry_logs.filter(x=>x.result==='admitted').length,1)
 assert.equal(afterScan.gate_attempts.filter(x=>x.scanned_by==='demo3'||x.actor==='demo3').length,1)
 console.log('Scan: committed before lost response, hold state after <12s, explicit same-key recheck returned Admitted, one entry log/receipt')

 await as('demo1');await title('Lead dashboard').waitFor();await nav('Gate')
 await p.getByLabel('Attendee name or pass reference').fill('Synthetic Override Guest')
 await btn('Find attendee').click()
 await p.getByLabel('Required override reason').fill('Verified the attendee in person')
 const manual=btn('Allow entry and log reason')
 await manual.evaluate(e=>{e.click();e.click()})
 await btn('Recheck').waitFor()
 assert.equal(await manual.isDisabled(),true)
 assert.equal(await p.locator('.gate-verdict').count(),0)
 await btn('Recheck').click()
 await title('Admitted').waitFor()
 assert.equal(requests.override.length,2)
 assert.match(requests.override[0].requestId,uuid)
 assert.deepEqual(requests.override[0],requests.override[1])
 assert.equal((await snapshot()).entry_logs.filter(x=>x.result==='override').length,1)
 console.log('Manual override: 503 -> held guest -> same ID/reason -> one confirmed override')

 await as('demo0');await title('Organizer dashboard').waitFor()
 await nav('Board')
 const task=p.getByRole('button',{name:/Confirm sound check/}).first()
 await task.click()
 const dialog=p.getByRole('dialog',{name:'Task details'})
 await dialog.waitFor()
 const draft=dialog.getByPlaceholder('Write an update')
 const body='Disposable retry comment '+Date.now()
 await draft.fill(body)
 await draft.locator('..').evaluate(e=>{e.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));e.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
 await btn('Retry update').waitFor()
 assert.equal(requests.message.length,1)
 assert.equal(await draft.inputValue(),body)
 assert.equal(await draft.isDisabled(),true)
 await dialog.getByRole('button',{name:'Close',exact:true}).click()
 await task.click();await btn('Retry update').waitFor()
 assert.equal(await draft.inputValue(),body)
 await btn('Retry update').evaluate(e=>{e.click();e.click()})
 await dialog.waitFor({state:'hidden'})
 assert.equal(requests.message.length,2)
 assert.match(requests.message[0].requestId,uuid)
 assert.deepEqual(requests.message[0],requests.message[1])
 assert.equal(responses[0].id,responses[1].id)
 assert.equal((await snapshot()).messages.filter(x=>x.body===body).length,1)
 await task.click();await draft.fill(body);await btn('Send update').click()
 await dialog.getByRole('alert').getByText('Retry key conflict').waitFor()
 assert.equal(await draft.inputValue(),body)
 assert.equal(await draft.isDisabled(),false)
 assert.equal(await btn('Retry update').count(),0)
 await btn('Send update').click()
 await dialog.waitFor({state:'hidden'})
 assert.equal(requests.message.length,4)
 assert.notEqual(requests.message[2].requestId,requests.message[0].requestId)
 assert.notEqual(requests.message[3].requestId,requests.message[2].requestId)
 assert.equal((await snapshot()).messages.filter(x=>x.body===body).length,2)
 assert.deepEqual(errors,[])
 console.log('Comment: committed before lost response, one row after same-ID retry across modal reopen; definitive 409 preserved draft; new deliberate identical comment saved separately.')
}finally{await b.close()}
